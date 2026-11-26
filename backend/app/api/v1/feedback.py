"""의견 보내기 API(사용자 요청 2026-11-26). 로그인하지 않아도 보낼 수 있다(회원이면 닉네임을 함께 전달).

POST /feedback {message, contact?, page?} → {received: true}. CSRF 헤더 필요. 저장만 하고 메일은 매일 아침 7시 정리 메일로.
스팸 방지: IP당 분당 1번(미들웨어)·하루 5번, 서비스 전체 하루 상한(services/feedback).
"""

from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import request_ip, require_csrf_header
from app.db.redis import redis_dep
from app.db.session import get_session
from app.domain.feedback import FeedbackInvalidError
from app.schemas.feedback import FeedbackRequest, FeedbackResponse
from app.services import auth as auth_svc
from app.services import feedback as svc
from app.services.chat import KV

router = APIRouter(tags=["feedback"])


@router.post(
    "/feedback", response_model=FeedbackResponse, dependencies=[Depends(require_csrf_header)]
)
async def send_feedback(
    req: FeedbackRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
    kv: Annotated[KV, Depends(redis_dep)],
    ip: Annotated[str, Depends(request_ip)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> FeedbackResponse:
    user = await auth_svc.current_user(session, hm_session)
    try:
        await svc.submit(
            session,
            kv,
            user=user,
            ip=ip,
            message=req.message,
            contact=req.contact,
            page=req.page,
        )
    except FeedbackInvalidError as e:
        raise HTTPException(status_code=422, detail=str(e)) from None
    except svc.FeedbackLimitError as e:
        detail = (
            "의견은 하루 5번까지 보낼 수 있어요. 내일 다시 보내 주세요."
            if e.per_ip
            else "오늘은 의견을 더 받을 수 없어요. 내일 다시 보내 주세요."
        )
        raise HTTPException(status_code=429, detail=detail) from None
    return FeedbackResponse(received=True)
