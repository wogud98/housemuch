"""상담 챗봇 API(T-007). 로그인·동의를 마친 사용자만, 계정당 하루 질문 수 제한. 응답은 캐시하지 않는다."""

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.provider import ProviderNotConfiguredError, ProviderUnavailableError
from app.db.redis import redis_dep
from app.db.session import get_session
from app.schemas.chat import ChatRequest, ChatResponse
from app.services import auth as auth_svc
from app.services.chat import KV, QuotaExceededError, ask

router = APIRouter(tags=["chat"])
# 답을 쓰는 동안 이 간격으로 빈 신호를 보낸다. 운영의 CloudFront는 응답 사이가 60초 넘게 비면 연결을 끊는다
HEARTBEAT_S = 15.0
logger = logging.getLogger(__name__)


_ERRORS: dict[type[Exception], tuple[int, str]] = {
    QuotaExceededError: (429, "오늘 질문 수를 모두 썼습니다. 내일 다시 이용해 주세요."),
    ProviderNotConfiguredError: (503, "상담 기능이 아직 준비되지 않았습니다."),
    ProviderUnavailableError: (
        503,
        "상담 요청이 잠시 몰려 있거나 답이 너무 늦어 멈췄습니다. 잠시 뒤 다시 시도해 주세요(질문 수는 차감되지 않았습니다).",
    ),
}


async def _client_id(session: AsyncSession, hm_session: str | None) -> str:
    # 상담은 로그인하고 첫 동의(만 14세·처리방침)를 마친 사용자만(사용자 결정 2026-11-24). 질문 수는 계정 기준
    user = await auth_svc.current_user(session, hm_session)
    if user is None:
        raise HTTPException(status_code=401, detail="상담은 로그인한 뒤 이용할 수 있습니다.")
    if auth_svc.needs_consent(user):
        raise HTTPException(status_code=403, detail="첫 로그인 동의를 마친 뒤 이용할 수 있습니다.")
    return f"user:{user.id}"


@router.post("/chat", response_model=ChatResponse)
async def chat(
    req: ChatRequest,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    kv: Annotated[KV, Depends(redis_dep)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> ChatResponse:
    client = await _client_id(session, hm_session)
    try:
        result = await ask(session, kv, client, req)
    except tuple(_ERRORS) as e:
        status, detail = _ERRORS[type(e)]
        raise HTTPException(status_code=status, detail=detail) from e
    response.headers["Cache-Control"] = "no-store"
    return result


def _sse(event: str, data: object) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/chat/stream")
async def chat_stream(
    req: ChatRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
    kv: Annotated[KV, Depends(redis_dep)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> StreamingResponse:
    """/chat과 같지만 진행 단계를 Server-Sent Events로 먼저 보낸다(화면의 "계산 중…").

    event: stage  data: {"stage": "classify"|"calc"|"retrieve"|"write"}
    event: result data: ChatResponse
    event: error  data: {"status": 429|503, "detail": "..."}
    """
    client = await _client_id(
        session, hm_session
    )  # 로그인 확인은 스트림을 열기 전에(보통 HTTP 오류로)

    async def events() -> AsyncIterator[str]:
        queue: asyncio.Queue[str | None] = asyncio.Queue()

        async def on_stage(stage: str) -> None:
            await queue.put(_sse("stage", {"stage": stage}))

        async def work() -> None:
            try:
                result = await ask(session, kv, client, req, on_stage)
                await queue.put(_sse("result", result.model_dump(mode="json")))
            except tuple(_ERRORS) as e:
                status, detail = _ERRORS[type(e)]
                await queue.put(_sse("error", {"status": status, "detail": detail}))
            except Exception:  # Redis 장애 등 예상 밖 오류: 말없이 끊지 않고 알린다
                logger.exception("상담 스트림 처리 실패")
                await queue.put(
                    _sse(
                        "error",
                        {
                            "status": 500,
                            "detail": "상담을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
                        },
                    )
                )
            finally:
                await queue.put(None)

        task = asyncio.create_task(work())
        try:
            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=HEARTBEAT_S)
                except TimeoutError:
                    yield ": ping\n\n"  # SSE 주석: 화면은 무시. CloudFront가 조용한 연결을 끊지 않게
                    continue
                if item is None:
                    break
                yield item
        finally:
            if not task.done():  # 사용자가 창을 닫는 등 연결이 끊기면 작업도 멈춘다
                task.cancel()

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
