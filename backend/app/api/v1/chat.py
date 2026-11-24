"""상담 챗봇 API(T-007). 하루 질문 수는 로그인(동의 완료) 사용자는 계정, 아니면 IP 기준. 응답은 캐시하지 않는다."""

from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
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
    request: Request,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    kv: Annotated[KV, Depends(redis_dep)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> ChatResponse:
    # 질문 수 기준: 로그인하고 동의한 사용자는 계정, 아니면 IP(ADR-0007)
    user = await auth_svc.current_user(session, hm_session)
    if user is not None and not auth_svc.needs_consent(user):
        client = f"user:{user.id}"
    else:
        client = f"ip:{request.client.host if request.client else 'unknown'}"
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
