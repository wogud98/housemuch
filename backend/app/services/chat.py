"""상담 챗봇 서비스(T-007): 질문 수 제한 → 개인정보 지우기 → 대화 흐름 → 대화 상태 저장.

- 질문 수: 계정·기기·IP마다 한국 시간 3시간 구간마다 chat_daily_limit회(10회), 서비스 전체는 하루 상한. Redis 카운터.
- 대화 상태: 개인정보를 지운 최근 6개 메시지와 되묻기 중인 계산 값만 Redis에 1시간(사용자 결정 2026-11-24). DB에는 저장하지 않는다.
- 대화 흐름(app.ai)에 실제 LLM 단계·계산 도구·근거 검색을 넣어 준다(계층: services → ai).
"""

import asyncio
import json
import logging
import time
import uuid
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai import llm_steps
from app.ai.chat_graph import ChatDeps, Evidence, Stage, run_chat
from app.ai.provider import ProviderNotConfiguredError, ProviderUnavailableError, embed_query
from app.core.clock import now_kst, today_kst
from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.db.redis import KV, incr_with_ttl
from app.domain.attest import Receipt
from app.domain.chat_rules import smalltalk_reply
from app.domain.pii import scrub
from app.domain.policy_loans import HomeStatus
from app.domain.quota import Counter, Limits, counters, window_reset
from app.domain.slot_display import describe
from app.repositories import chat_log as chat_log_repo
from app.repositories import knowledge as knowledge_repo
from app.schemas.chat import (
    ChatRatingRequest,
    ChatRequest,
    ChatResponse,
    ChatSource,
    LoanCalcArgs,
    UnderstoodValue,
)
from app.services.chat_tools import attest_receipt, loan_calc_all, options_for

logger = logging.getLogger(__name__)
STATE_TTL_S = 60 * 60
HISTORY_KEEP = 6
RATABLE_KEEP = 5  # 👍/👎를 받을 수 있는 최근 답 수(대화 상태와 같이 1시간)
ANSWER_TIMEOUT_S = 90  # 이보다 오래 걸리면 멈추고 질문 수를 되돌린다


EVIDENCE_K = 3


class QuotaExceededError(Exception):
    pass


class ServiceBusyError(Exception):
    """서비스 전체 하루 상한에 닿음(비용 폭주 방지)."""


def _now() -> datetime:
    return now_kst()


def _today() -> date:
    return today_kst()


def quota_reset_at() -> datetime:
    """1인 질문 수가 다시 채워지는 때(다음 3시간 구간 시작, 한국 시간)."""
    return window_reset(_now(), get_settings().chat_quota_window_hours)


@dataclass(frozen=True)
class Quota:
    """한 질문을 셀 카운터들(계정·기기·IP·서비스 전체). api가 요청에서 만들어 넘긴다."""

    account: str
    device: str | None = None
    ip: str | None = None

    def counters(self) -> list[Counter]:
        s = get_settings()
        limits = Limits(
            account=s.chat_daily_limit,
            device=s.chat_device_daily_limit,
            ip=s.chat_ip_daily_limit,
            total=s.chat_total_daily_limit,
        )
        secret = s.ip_secret()
        return counters(
            _now(),
            limits,
            window_hours=s.chat_quota_window_hours,
            account=self.account,
            device=self.device,
            ip=self.ip,
            secret=secret,
        )


def _as_quota(client: "str | Quota") -> Quota:
    return client if isinstance(client, Quota) else Quota(account=client)


async def consume_quota(kv: KV, client: "str | Quota") -> int:
    """질문 한 번을 모든 카운터에 세고 남은 수(가장 적게 남은 것)를 돌려준다.
    하나라도 다 찼으면 센 것을 되돌리고 QuotaExceededError(서비스 전체면 ServiceBusyError)."""
    done: list[Counter] = []
    remaining: list[int] = []
    for c in _as_quota(client).counters():
        used = await incr_with_ttl(kv, c.key)
        done.append(c)
        if used > c.limit:
            for d in done:
                await kv.decr(d.key)
            raise ServiceBusyError if c.kind == "all" else QuotaExceededError
        if c.kind != "all":
            remaining.append(c.limit - used)
    return min(remaining)


SMALLTALK_REFUND_LIMIT = 10


async def _smalltalk_refund_allowed(kv: KV, client: "str | Quota") -> bool:
    """이번 3시간 구간에 잡담으로 되돌려 준 횟수가 한도 안인가(계정 기준)."""
    account = _as_quota(client).counters()[0]  # 계정 카운터(구간 이름이 붙은 키)
    key = account.key.replace("chat:quota:", "chat:quota:smalltalk:", 1)
    return await incr_with_ttl(kv, key) <= SMALLTALK_REFUND_LIMIT


async def refund_quota(kv: KV, client: "str | Quota") -> None:
    """서비스 쪽 장애(LLM 몰림)·잡담·취소로 답하지 못한 질문은 세지 않는다(모든 카운터에서)."""
    for c in _as_quota(client).counters():
        await kv.decr(c.key)


async def remaining_quota(kv: KV, client: "str | Quota") -> int:
    left = [
        max(0, c.limit - int(await kv.get(c.key) or 0))
        for c in _as_quota(client).counters()
        if c.kind != "all"
    ]
    return min(left)


async def ask(
    session: AsyncSession,
    kv: KV,
    client: "str | Quota",
    req: ChatRequest,
    on_stage: Stage | None = None,
) -> ChatResponse:
    started = time.monotonic()

    async def log(category: str | None, kind: str, calc: bool) -> None:
        """이용 기록(글·계정 없이 종류·분류·시간·성공만). 기록이 실패해도 답에는 영향 없게."""
        try:
            await chat_log_repo.add_event(
                session,
                category=category,
                kind=kind,
                ms=int((time.monotonic() - started) * 1000),
                calc=calc,
            )
            await session.commit()
        except Exception as e:  # 통계 기록 실패로 답을 버리지 않는다
            logger.warning("상담 이용 기록 실패: %s", type(e).__name__)
            await session.rollback()

    # 인사·감사 같은 잡담은 정해진 안내로 답하고 질문 수를 쓰지 않는다(LLM 호출 없음)
    if req.values is None and (reply := smalltalk_reply(req.question)) is not None:
        await log("smalltalk", "answer", False)
        return ChatResponse(
            conversation_id=req.conversation_id or uuid.uuid4().hex,
            kind="answer",
            answer=reply,
            remaining=await remaining_quota(kv, client),
            daily_limit=get_settings().chat_daily_limit,
        )
    remaining = await consume_quota(kv, client)
    try:
        async with asyncio.timeout(ANSWER_TIMEOUT_S):  # 무기한 기다리지 않게
            res, smalltalk, category = await _ask(session, kv, req, remaining, on_stage)
            # 규칙이 모르는 잡담을 LLM이 잡은 경우: 질문 수를 쓰지 않는다. 다만 잡담을 반복해 LLM을 공짜로
            # 부르지 못하게 3시간 구간에 SMALLTALK_REFUND_LIMIT번까지만 되돌린다(2026-11-26 검토)
            if smalltalk and await _smalltalk_refund_allowed(kv, client):
                await refund_quota(kv, client)
                res = res.model_copy(update={"remaining": remaining + 1})
            await log(category, res.kind, bool(res.calcs))
            return res
    except ProviderNotConfiguredError:
        await refund_quota(kv, client)
        raise
    except (QuotaExceededError, ServiceBusyError):
        raise
    except (
        asyncio.CancelledError
    ):  # 사용자가 패널·탭을 닫거나 화면 쪽 제한 시간에 걸려 연결이 끊김: 답을 못 줬으니 되돌림
        await asyncio.shield(refund_quota(kv, client))
        raise
    except Exception as e:  # LLM 제공자 오류(503·429 등)·시간 초과: 사용자 탓이 아니니 질문 수를 되돌리고 잠시 뒤 다시
        await refund_quota(kv, client)
        logger.warning("상담 LLM 호출 실패: %s", type(e).__name__)
        await log(None, "failed", False)
        raise ProviderUnavailableError from e


class RatingTargetGoneError(NotFoundError):
    """평가하려는 답이 대화 상태에 없음(1시간이 지났거나 오래된 답)."""

    default_detail = "시간이 지나 평가할 수 없는 답이에요."


async def rate(session: AsyncSession, kv: KV, user_id: int, req: ChatRatingRequest) -> None:
    """👍/👎 저장. 질문·답은 서버의 대화 상태(개인정보를 지운 글)에서 꺼낸다(화면이 보낸 글을 믿지 않음)."""
    raw = await kv.get(f"chat:conv:{req.conversation_id}")
    state: dict[str, Any] = json.loads(raw) if raw else {}
    found = next((a for a in state.get("answers", []) if a.get("turn") == req.turn), None)
    if found is None:
        raise RatingTargetGoneError
    reason = scrub(req.reason).strip()[:300] if req.reason and req.rating < 0 else None
    await chat_log_repo.upsert_rating(
        session,
        user_id=user_id,
        conversation_id=req.conversation_id,
        turn=req.turn,
        rating=req.rating,
        category=found.get("category"),
        kind=str(found.get("kind", "answer")),
        question=str(found.get("question", "")),
        answer=str(found.get("answer", "")),
        reason=reason or None,
    )
    await session.commit()


def profile_slots(req: ChatRequest) -> dict[str, Any] | None:
    """상담 전 설문(입력창) → 계산 값. 적은 금액만 넘긴다(빈 칸은 질문에서 읽은 값이나 되물음으로).
    생애최초·집 없는 세대주는 '예'일 때만 참(모름은 거짓 = 낮은 LTV, 부풀리지 않음)."""
    p = req.profile
    if p is None:
        return None
    s, a = p.situation, p.amounts
    no_home = s.home is HomeStatus.NO_HOME
    out: dict[str, Any] = {
        "first_home": s.first_home is True and no_home,
        "no_home_household_head": no_home and s.household_head is True,
    }
    for key in ("savings", "annual_income", "other_monthly_payment"):
        v = getattr(a, key)
        if v is not None:
            out[key] = v
    out["situation"] = s.model_dump(mode="json")
    # 생애최초 '모름'은 계산에서 아니요(부풀리지 않음)지만 '이렇게 이해했어요'에는 모름으로 보인다(코드 검토 2026-11-27)
    out["first_home_unknown"] = no_home and s.first_home is None
    return out


# 대화 상태(Redis 1시간)에 남기지 않는 값: 내 정보(민감정보 포함)은 질문마다 화면이 다시 보낸다
_NOT_KEPT = ("situation",)


def _scrubbed_values(req: ChatRequest) -> dict[str, Any] | None:
    """화면 입력 칸 값. 지역 칸도 질문 글처럼 개인 식별 정보를 지운 뒤 쓴다(전화번호 등을 적는 경우, 2026-11-26 검토)."""
    if req.values is None:
        return None
    v = req.values.model_dump(exclude_none=True)
    if "region_name" in v:
        v["region_name"] = scrub(v["region_name"])
    return v


async def _ask(
    session: AsyncSession, kv: KV, req: ChatRequest, remaining: int, on_stage: Stage | None
) -> tuple[ChatResponse, bool, str | None]:
    """(응답, 잡담이었나, 질문 분류)."""
    conv_id = req.conversation_id or uuid.uuid4().hex
    key = f"chat:conv:{conv_id}"
    raw = await kv.get(key)
    state: dict[str, Any] = json.loads(raw) if raw else {}
    question = scrub(req.question)

    async def calc(args: LoanCalcArgs) -> list[Receipt]:
        return await loan_calc_all(session, args)

    async def retrieve(q: str) -> list[Evidence]:
        vec = await asyncio.to_thread(embed_query, q)
        # 근거는 3조각까지(4→3, 답변 입력 토큰 절약. 문서 수가 적어 3이면 충분, 2026-11-25)
        rows = await knowledge_repo.search_evidence(session, vec, _today(), k=EVIDENCE_K)
        return [Evidence(t, p, c) for t, p, c in rows]

    deps = ChatDeps(
        classify=llm_steps.classify,
        calc=calc,
        attest=attest_receipt,
        retrieve=retrieve,
        write=llm_steps.write,
    )
    out = await run_chat(
        deps,
        question,
        state.get("history", []),
        state.get("slots", {}),
        on_stage=on_stage,
        form=_scrubbed_values(req),
        profile=profile_slots(req),
    )
    kind, answer, slots = out.kind, out.answer, out.slots

    history = [
        *state.get("history", []),
        {"role": "user", "content": question},
        {"role": "assistant", "content": answer},
    ]
    # 👍/👎용: 답마다 번호를 붙이고 최근 몇 개의 (개인정보를 지운) 질문·답을 대화 상태에 같이 둔다(같은 1시간)
    turn = int(state.get("turn", 0)) + 1
    answers = [
        *state.get("answers", []),
        {
            "turn": turn,
            "question": question,
            "answer": answer,
            "category": out.category,
            "kind": kind,
        },
    ][-RATABLE_KEEP:]
    await kv.set(
        key,
        json.dumps(
            {
                "history": history[-HISTORY_KEEP:],
                "slots": {k: v for k, v in slots.items() if k not in _NOT_KEPT},
                "turn": turn,
                "answers": answers,
            },
            ensure_ascii=False,
        ),
        ex=STATE_TTL_S,
    )

    calcs: list[dict[str, object]] = [
        {**r.outputs, "region": r.inputs.get("region_full_name")} for r in out.receipts
    ]
    loan_options = [await options_for(r) for r in out.receipts]
    seen: set[str] = set()
    sources = []
    for ev in out.evidence:
        if ev.doc_path not in seen:
            seen.add(ev.doc_path)
            sources.append(ChatSource(title=ev.title, doc_path=ev.doc_path))
    response = ChatResponse(
        conversation_id=conv_id,
        turn=turn,
        kind=kind if kind in ("answer", "ask", "refuse", "error") else "answer",
        answer=answer,
        calc=calcs[0] if calcs else None,
        calcs=calcs,
        loan_options=loan_options if any(o is not None for o in loan_options) else [],
        sources=sources,
        understood=[UnderstoodValue(**d) for d in describe(slots)],
        missing=out.missing,
        notices=out.notices,
        remaining=remaining,
        daily_limit=get_settings().chat_daily_limit,
        reset_at=quota_reset_at().isoformat(),
    )
    return response, out.kind == "smalltalk", out.category
