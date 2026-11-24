"""상담 챗봇 API(T-007). 로그인·동의를 마친 사용자만, 계정당 하루 질문 수 제한. 응답은 캐시하지 않는다."""

from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.provider import ProviderNotConfiguredError, ProviderUnavailableError
from app.db.redis import redis_dep
from app.db.session import get_session
from app.schemas.chat import ChatRequest, ChatResponse
from app.services import auth as auth_svc
from app.services.chat import KV, QuotaExceededError, ask

router = APIRouter(tags=["chat"])


@router.post("/chat", response_model=ChatResponse)
async def chat(
    req: ChatRequest,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    kv: Annotated[KV, Depends(redis_dep)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> ChatResponse:
    # 상담은 로그인하고 첫 동의(만 14세·처리방침)를 마친 사용자만(사용자 결정 2026-11-24). 질문 수는 계정 기준
    user = await auth_svc.current_user(session, hm_session)
    if user is None:
        raise HTTPException(status_code=401, detail="상담은 로그인한 뒤 이용할 수 있습니다.")
    if auth_svc.needs_consent(user):
        raise HTTPException(status_code=403, detail="첫 로그인 동의를 마친 뒤 이용할 수 있습니다.")
    client = f"user:{user.id}"
    try:
        result = await ask(session, kv, client, req)
    except QuotaExceededError as e:
        raise HTTPException(
            status_code=429, detail="오늘 질문 수를 모두 썼습니다. 내일 다시 이용해 주세요."
        ) from e
    except ProviderNotConfiguredError as e:
        raise HTTPException(status_code=503, detail="상담 기능이 아직 준비되지 않았습니다.") from e
    except ProviderUnavailableError as e:
        raise HTTPException(
            status_code=503,
            detail="상담 요청이 잠시 몰려 있습니다. 잠시 뒤 다시 시도해 주세요(질문 수는 차감되지 않았습니다).",
        ) from e
    response.headers["Cache-Control"] = "no-store"
    return result
