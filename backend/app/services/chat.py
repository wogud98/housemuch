"""상담 챗봇 서비스(T-007): 질문 수 제한 → 개인정보 지우기 → 대화 흐름 → 대화 상태 저장.

- 질문 수: 로그인·동의 사용자 계정 기준 하루 chat_daily_limit회(테스트용 5회), 한국 시간 자정에 초기화. Redis 카운터.
- 대화 상태: 개인정보를 지운 최근 6개 메시지와 되묻기 중인 계산 값만 Redis에 30분. DB에는 저장하지 않는다.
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
from app.ai.chat_graph import ChatDeps, Evidence, run_chat
from app.ai.provider import ProviderNotConfiguredError, ProviderUnavailableError, embed_query
from app.core.config import get_settings
from app.domain.attest import Receipt
from app.domain.pii import scrub
from app.repositories import knowledge as knowledge_repo
from app.schemas.chat import ChatRequest, ChatResponse, ChatSource, LoanCalcArgs
from app.services.chat_tools import RegionNotResolvedError, attest_receipt, loan_calc

logger = logging.getLogger(__name__)
KST = timezone(timedelta(hours=9), name="KST")
STATE_TTL_S = 30 * 60
HISTORY_KEEP = 6


class KV(Protocol):
    async def get(self, key: str) -> Any: ...
    async def set(self, key: str, value: str, ex: int | None = None) -> Any: ...
    async def incr(self, key: str) -> int: ...
    async def expire(self, key: str, seconds: int) -> Any: ...
    async def decr(self, key: str) -> int: ...
    async def delete(self, key: str) -> Any: ...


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


async def ask(session: AsyncSession, kv: KV, client: str, req: ChatRequest) -> ChatResponse:
    remaining = await consume_quota(kv, client)
    try:
        return await _ask(session, kv, req, remaining)
    except ProviderNotConfiguredError:
        await refund_quota(kv, client)
        raise
    except (RegionNotResolvedError, QuotaExceededError):
        raise
    except (
        Exception
    ) as e:  # LLM 제공자 오류(503·429 등): 사용자 탓이 아니니 질문 수를 되돌리고 잠시 뒤 다시
        await refund_quota(kv, client)
        logger.warning("상담 LLM 호출 실패: %s", type(e).__name__)
        raise ProviderUnavailableError from e


async def _ask(session: AsyncSession, kv: KV, req: ChatRequest, remaining: int) -> ChatResponse:
    conv_id = req.conversation_id or uuid.uuid4().hex
    key = f"chat:conv:{conv_id}"
    raw = await kv.get(key)
    state: dict[str, Any] = json.loads(raw) if raw else {}
    question = scrub(req.question)

    async def calc(args: LoanCalcArgs) -> Receipt:
        return await loan_calc(session, args)

    async def retrieve(q: str) -> list[Evidence]:
        vec = await asyncio.to_thread(embed_query, q)
        rows = await knowledge_repo.search_evidence(session, vec, _today())
        return [Evidence(t, p, c) for t, p, c in rows]

    deps = ChatDeps(
        classify=llm_steps.classify,
        calc=calc,
        attest=attest_receipt,
        retrieve=retrieve,
        write=llm_steps.write,
    )
    try:
        out = await run_chat(deps, question, state.get("history", []), state.get("pending", {}))
        kind, answer, pending = out.kind, out.answer, out.pending
    except RegionNotResolvedError as e:
        kind, answer, pending, out = (
            "ask",
            f"'{e}' 지역을 찾지 못했습니다. 시·구·동 이름으로 다시 알려 주세요.",
            {},
            None,
        )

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

    calc_out: dict[str, object] | None = None
    if out is not None and out.receipt is not None:
        calc_out = {**out.receipt.outputs, "region": out.receipt.inputs.get("region_full_name")}
    seen: set[str] = set()
    sources = []
    for ev in out.evidence if out is not None else []:
        if ev.doc_path not in seen:
            seen.add(ev.doc_path)
            sources.append(ChatSource(title=ev.title, doc_path=ev.doc_path))
    return ChatResponse(
        conversation_id=conv_id,
        kind=kind if kind in ("answer", "ask", "refuse", "error") else "answer",
        answer=answer,
        calc=calc_out,
        sources=sources,
        notices=out.notices if out is not None else [],
        remaining=remaining,
    )
