"""상담 챗봇 서비스(T-007): 질문 수 제한 → 개인정보 지우기 → 대화 흐름 → 대화 상태 저장.

- 질문 수: 계정·기기·IP마다 한국 시간 3시간 구간마다 chat_daily_limit회(10회), 서비스 전체는 하루 상한. Redis 카운터.
- 대화 상태: 개인정보를 지운 최근 6개 메시지와 되묻기 중인 계산 값만 Redis에 1시간(사용자 결정 2026-11-24). DB에는 저장하지 않는다.
- 대화 흐름(app.ai)에 실제 LLM 단계·계산 도구·근거 검색을 넣어 준다(계층: services → ai).
"""

import asyncio
import json
import logging
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any, Protocol

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai import llm_steps
from app.ai.chat_graph import ChatDeps, Evidence, Stage, run_chat
from app.ai.provider import ProviderNotConfiguredError, ProviderUnavailableError, embed_query
from app.core.config import get_settings
from app.domain.attest import Receipt
from app.domain.chat_rules import smalltalk_reply
from app.domain.pii import scrub
from app.domain.quota import Counter, Limits, counters, window_reset
from app.domain.slot_display import describe
from app.repositories import knowledge as knowledge_repo
from app.schemas.chat import ChatRequest, ChatResponse, ChatSource, LoanCalcArgs, UnderstoodValue
from app.services.chat_tools import attest_receipt, loan_calc

logger = logging.getLogger(__name__)
KST = timezone(timedelta(hours=9), name="KST")
STATE_TTL_S = 60 * 60
HISTORY_KEEP = 6
ANSWER_TIMEOUT_S = 90  # 이보다 오래 걸리면 멈추고 질문 수를 되돌린다


class KV(Protocol):
    async def get(self, key: str) -> Any: ...
    async def set(self, key: str, value: str, ex: int | None = None) -> Any: ...
    async def incr(self, key: str) -> int: ...
    async def expire(self, key: str, seconds: int) -> Any: ...
    async def decr(self, key: str) -> int: ...
    async def delete(self, key: str) -> Any: ...
    async def getdel(self, key: str) -> Any: ...


EVIDENCE_K = 3


class QuotaExceededError(Exception):
    pass


class ServiceBusyError(Exception):
    """서비스 전체 하루 상한에 닿음(비용 폭주 방지)."""


def _now() -> datetime:
    return datetime.now(KST)


def _today() -> date:
    return _now().date()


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
        secret = s.quota_hash_secret.get_secret_value() if s.quota_hash_secret else "dev"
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
        used = int(await kv.incr(c.key))
        done.append(c)
        if used == 1:
            await kv.expire(c.key, 2 * 24 * 3600)  # 구간이 지나면 새 키를 쓰니 넉넉히 두고 지운다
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
    used = int(await kv.incr(key))
    if used == 1:
        await kv.expire(key, 2 * 24 * 3600)
    return used <= SMALLTALK_REFUND_LIMIT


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
    # 인사·감사 같은 잡담은 정해진 안내로 답하고 질문 수를 쓰지 않는다(LLM 호출 없음)
    if req.values is None and (reply := smalltalk_reply(req.question)) is not None:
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
            res, smalltalk = await _ask(session, kv, req, remaining, on_stage)
            # 규칙이 모르는 잡담을 LLM이 잡은 경우: 질문 수를 쓰지 않는다. 다만 잡담을 반복해 LLM을 공짜로
            # 부르지 못하게 3시간 구간에 SMALLTALK_REFUND_LIMIT번까지만 되돌린다(2026-11-26 검토)
            if smalltalk and await _smalltalk_refund_allowed(kv, client):
                await refund_quota(kv, client)
                res = res.model_copy(update={"remaining": remaining + 1})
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
        raise ProviderUnavailableError from e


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
) -> tuple[ChatResponse, bool]:
    """(응답, 잡담이었나)."""
    conv_id = req.conversation_id or uuid.uuid4().hex
    key = f"chat:conv:{conv_id}"
    raw = await kv.get(key)
    state: dict[str, Any] = json.loads(raw) if raw else {}
    question = scrub(req.question)

    async def calc(args: LoanCalcArgs) -> Receipt:
        return await loan_calc(session, args)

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
    )
    kind, answer, slots = out.kind, out.answer, out.slots

    history = [
        *state.get("history", []),
        {"role": "user", "content": question},
        {"role": "assistant", "content": answer},
    ]
    await kv.set(
        key,
        json.dumps({"history": history[-HISTORY_KEEP:], "slots": slots}, ensure_ascii=False),
        ex=STATE_TTL_S,
    )

    calcs: list[dict[str, object]] = [
        {**r.outputs, "region": r.inputs.get("region_full_name")} for r in out.receipts
    ]
    seen: set[str] = set()
    sources = []
    for ev in out.evidence:
        if ev.doc_path not in seen:
            seen.add(ev.doc_path)
            sources.append(ChatSource(title=ev.title, doc_path=ev.doc_path))
    response = ChatResponse(
        conversation_id=conv_id,
        kind=kind if kind in ("answer", "ask", "refuse", "error") else "answer",
        answer=answer,
        calc=calcs[0] if calcs else None,
        calcs=calcs,
        sources=sources,
        understood=[UnderstoodValue(**d) for d in describe(slots)],
        missing=out.missing,
        notices=out.notices,
        remaining=remaining,
        daily_limit=get_settings().chat_daily_limit,
        reset_at=quota_reset_at().isoformat(),
    )
    return response, out.kind == "smalltalk"
