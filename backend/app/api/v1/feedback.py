"""의견 보내기 API(사용자 요청 2026-11-26). 로그인하지 않아도 보낼 수 있다(회원이면 닉네임을 함께 전달).

POST /feedback {message, contact?, page?} → {received: true}. CSRF 헤더 필요. IP별 분당 제한은 미들웨어, 하루 전체 상한은 서비스.
"""

from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import require_csrf_header
from app.db.redis import redis_dep
from app.db.session import get_session
from app.domain.feedback import FeedbackInvalidError
from app.schemas.feedback import FeedbackRequest, FeedbackResponse
from app.services import auth as auth_svc
from app.services import feedback as svc
from app.services.chat import KV

router = APIRouter(tags=["feedback"])


def get_mailer() -> svc.Mailer | None:
    """메일 보내는 함수(테스트에서 가짜로 바꾼다)."""
    return svc.mailer_from_settings()


@router.post(
    "/feedback", response_model=FeedbackResponse, dependencies=[Depends(require_csrf_header)]
)
async def send_feedback(
    req: FeedbackRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
    kv: Annotated[KV, Depends(redis_dep)],
    mailer: Annotated[svc.Mailer | None, Depends(get_mailer)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> FeedbackResponse:
    user = await auth_svc.current_user(session, hm_session)
    try:
        await svc.submit(
            session,
            kv,
            user=user,
            message=req.message,
            contact=req.contact,
            page=req.page,
            mailer=mailer,
        )
    except FeedbackInvalidError as e:
        raise HTTPException(status_code=422, detail=str(e)) from None
    except svc.FeedbackLimitError:
        raise HTTPException(
            status_code=429, detail="오늘은 의견을 더 받을 수 없어요. 내일 다시 보내 주세요."
        ) from None
    return FeedbackResponse(received=True)
