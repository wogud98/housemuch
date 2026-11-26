"""상담 챗봇 API(T-007). 로그인·동의를 마친 사용자만, 계정·기기·IP마다 3시간 구간별 질문 수 제한. 응답은 캐시하지 않는다."""

import asyncio
import json
import logging
import secrets
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.provider import ProviderNotConfiguredError, ProviderUnavailableError
from app.core.config import Environment, get_settings
from app.db.redis import redis_dep
from app.db.session import get_session
from app.domain.rate_limit import client_ip
from app.schemas.chat import ChatRequest, ChatResponse
from app.services import auth as auth_svc
from app.services.chat import KV, Quota, QuotaExceededError, ServiceBusyError, ask, quota_reset_at

router = APIRouter(tags=["chat"])
# 답을 쓰는 동안 이 간격으로 빈 신호를 보낸다. 운영의 CloudFront는 응답 사이가 60초 넘게 비면 연결을 끊는다
HEARTBEAT_S = 15.0
logger = logging.getLogger(__name__)


_ERRORS: dict[type[Exception], tuple[int, str]] = {
    QuotaExceededError: (
        429,
        "질문 수를 모두 썼습니다. 3시간마다 다시 채워집니다.",
    ),  # 시각은 _detail이 붙임
    ServiceBusyError: (429, "오늘은 상담 요청이 많아 마감했습니다. 내일 다시 이용해 주세요."),
    ProviderNotConfiguredError: (503, "상담 기능이 아직 준비되지 않았습니다."),
    ProviderUnavailableError: (
        503,
        "상담 요청이 잠시 몰려 있거나 답이 너무 늦어 멈췄습니다. 잠시 뒤 다시 시도해 주세요(질문 수는 차감되지 않았습니다).",
    ),
}


def _detail(e: Exception) -> tuple[int, str]:
    status, detail = _ERRORS[type(e)]
    if isinstance(e, QuotaExceededError):
        detail += f" {quota_reset_at():%H:%M}부터 다시 물어볼 수 있어요."
    return status, detail


DEVICE_COOKIE = "hm_device"  # 브라우저마다 무작위 ID(질문 수를 계정과 함께 기기 단위로도 셈)
DEVICE_COOKIE_DAYS = 365


async def _quota(
    session: AsyncSession, request: Request, hm_session: str | None, device: str | None
) -> Quota:
    """상담은 로그인하고 첫 동의(만 14세·처리방침)를 마친 사용자만(사용자 결정 2026-11-24).
    질문 수는 계정·기기(브라우저 쿠키)·IP를 함께 센다(한 사람이 계정을 여러 개 만들어 한도를 늘리지 못하게, 2026-11-25)."""
    user = await auth_svc.current_user(session, hm_session)
    if user is None:
        raise HTTPException(status_code=401, detail="상담은 로그인한 뒤 이용할 수 있습니다.")
    if auth_svc.needs_consent(user):
        raise HTTPException(status_code=403, detail="첫 로그인 동의를 마친 뒤 이용할 수 있습니다.")
    peer = request.client.host if request.client else None
    ip = client_ip(
        request.headers.get("x-forwarded-for"), peer, get_settings().forwarded_client_hops
    )
    return Quota(account=f"user:{user.id}", device=device, ip=ip)


def _device_id(hm_device: str | None) -> tuple[str, bool]:
    """(기기 ID, 새로 만들었나). 쿠키 값이 이상하면 새로 만든다."""
    if (
        hm_device
        and 16 <= len(hm_device) <= 64
        and hm_device.replace("-", "").replace("_", "").isalnum()
    ):
        return hm_device, False
    return secrets.token_urlsafe(18), True


def _set_device_cookie(response: Response, device: str) -> None:
    response.set_cookie(
        DEVICE_COOKIE,
        device,
        max_age=DEVICE_COOKIE_DAYS * 24 * 3600,
        httponly=True,
        samesite="lax",
        secure=get_settings().env is Environment.PRODUCTION,
        path="/",
    )


@router.post("/chat", response_model=ChatResponse)
async def chat(
    req: ChatRequest,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    kv: Annotated[KV, Depends(redis_dep)],
    request: Request,
    hm_session: Annotated[str | None, Cookie()] = None,
    hm_device: Annotated[str | None, Cookie()] = None,
) -> ChatResponse:
    device, new = _device_id(hm_device)
    client = await _quota(session, request, hm_session, device)
    if new:
        _set_device_cookie(response, device)
    try:
        result = await ask(session, kv, client, req)
    except tuple(_ERRORS) as e:
        status, detail = _detail(e)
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
    request: Request,
    hm_session: Annotated[str | None, Cookie()] = None,
    hm_device: Annotated[str | None, Cookie()] = None,
) -> StreamingResponse:
    """/chat과 같지만 진행 단계를 Server-Sent Events로 먼저 보낸다(화면의 "계산 중…").

    event: stage  data: {"stage": "classify"|"calc"|"retrieve"|"write"}
    event: result data: ChatResponse
    event: error  data: {"status": 429|503, "detail": "..."}
    """
    device, new = _device_id(hm_device)
    # 로그인 확인은 스트림을 열기 전에(보통 HTTP 오류로)
    client = await _quota(session, request, hm_session, device)

    async def events() -> AsyncIterator[str]:
        queue: asyncio.Queue[str | None] = asyncio.Queue()

        async def on_stage(stage: str) -> None:
            await queue.put(_sse("stage", {"stage": stage}))

        async def work() -> None:
            try:
                result = await ask(session, kv, client, req, on_stage)
                await queue.put(_sse("result", result.model_dump(mode="json")))
            except tuple(_ERRORS) as e:
                status, detail = _detail(e)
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

    res = StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
    if new:
        _set_device_cookie(res, device)
    return res
