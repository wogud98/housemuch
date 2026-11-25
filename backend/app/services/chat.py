"""상담 챗봇 서비스(T-007): 질문 수 제한 → 개인정보 지우기 → 대화 흐름 → 대화 상태 저장.

- 질문 수: 로그인·동의 사용자 계정 기준 하루 chat_daily_limit회(테스트용 10회), 한국 시간 자정에 초기화. Redis 카운터.
- 대화 상태: 개인정보를 지운 최근 6개 메시지와 되묻기 중인 계산 값만 Redis에 1시간(사용자 결정 2026-11-24). DB에는 저장하지 않는다.
- 대화 흐름(app.ai)에 실제 LLM 단계·계산 도구·근거 검색을 넣어 준다(계층: services → ai).
"""

import asyncio
import json
import logging
import uuid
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
from app.repositories import knowledge as knowledge_repo
from app.schemas.chat import ChatRequest, ChatResponse, ChatSource, LoanCalcArgs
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


def _today() -> date:
    return datetime.now(KST).date()


async def consume_quota(kv: KV, client: str) -> int:
    """질문 한 번 쓰고 남은 수를 돌려준다. 다 썼으면 QuotaExceededError."""
    limit = get_settings().chat_daily_limit
    key = f"chat:quota:{client}:{_today().isoformat()}"
    used = await kv.incr(key)
    if used == 1:
        await kv.expire(key, 2 * 24 * 3600)
    if used > limit:
        raise QuotaExceededError
    return limit - used


async def refund_quota(kv: KV, client: str) -> None:
    """서비스 쪽 장애(LLM 몰림)로 답하지 못한 질문은 세지 않는다."""
    await kv.decr(f"chat:quota:{client}:{_today().isoformat()}")


async def remaining_quota(kv: KV, client: str) -> int:
    used = int(await kv.get(f"chat:quota:{client}:{_today().isoformat()}") or 0)
    return max(0, get_settings().chat_daily_limit - used)


async def ask(
    session: AsyncSession, kv: KV, client: str, req: ChatRequest, on_stage: Stage | None = None
) -> ChatResponse:
    # 인사·감사 같은 잡담은 정해진 안내로 답하고 질문 수를 쓰지 않는다(LLM 호출 없음)
    if (reply := smalltalk_reply(req.question)) is not None:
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
            if smalltalk:  # 규칙이 모르는 잡담을 LLM이 잡은 경우: 질문 수를 쓰지 않는다
                await refund_quota(kv, client)
                res = res.model_copy(update={"remaining": remaining + 1})
            return res
    except ProviderNotConfiguredError:
        await refund_quota(kv, client)
        raise
    except QuotaExceededError:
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
        state.get("pending", {}),
        on_stage=on_stage,
    )
    kind, answer, pending = out.kind, out.answer, out.pending

    history = [
        *state.get("history", []),
        {"role": "user", "content": question},
        {"role": "assistant", "content": answer},
    ]
    await kv.set(
        key,
        json.dumps({"history": history[-HISTORY_KEEP:], "pending": pending}, ensure_ascii=False),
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
        notices=out.notices,
        remaining=remaining,
        daily_limit=get_settings().chat_daily_limit,
    )
    return response, out.kind == "smalltalk"
