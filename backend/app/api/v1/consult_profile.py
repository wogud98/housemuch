"""상담 전 설문 "내 정보" API(로그인·첫 동의를 마친 사용자만, 바꾸는 요청은 CSRF 헤더 필요). specs/003 6-1.

GET    /me/consult-profile   저장된 설문(없으면 saved=false). 읽는 것도 접속으로 본다(30일 미접속 삭제 기준)
PUT    /me/consult-profile   저장(동의한 항목만, save_situation=false면 아무것도 남기지 않음)
DELETE /me/consult-profile   지우기
"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import require_csrf_header, require_member
from app.db.session import get_session
from app.models.auth import User
from app.schemas.consult_profile import ConsultProfileIn, ConsultProfileOut
from app.services import consult_profile as svc

router = APIRouter(tags=["consult-profile"])


@router.get("/me/consult-profile", response_model=ConsultProfileOut)
async def get_consult_profile(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    user: Annotated[User, Depends(require_member)],
) -> ConsultProfileOut:
    response.headers["Cache-Control"] = "no-store"
    return await svc.get_profile(session, user.id, datetime.now(UTC))


@router.put(
    "/me/consult-profile",
    response_model=ConsultProfileOut,
    dependencies=[Depends(require_csrf_header)],
)
async def put_consult_profile(
    body: ConsultProfileIn,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    user: Annotated[User, Depends(require_member)],
) -> ConsultProfileOut:
    response.headers["Cache-Control"] = "no-store"
    return await svc.save_profile(session, user.id, body, datetime.now(UTC))


@router.delete("/me/consult-profile", status_code=204, dependencies=[Depends(require_csrf_header)])
async def delete_consult_profile(
    session: Annotated[AsyncSession, Depends(get_session)],
    user: Annotated[User, Depends(require_member)],
) -> Response:
    await svc.delete_profile(session, user.id)
    return Response(status_code=204)
