"""재리 옷장 API(specs/002, 로그인·첫 동의를 마친 사용자만, 바꾸는 요청은 CSRF 헤더 필요).

GET  /me/wardrobe            내 옷장(가진 모자·쓴 모자·오늘 남은 상자·지금 확률·첫 로그인 보상 여부)
POST /me/wardrobe/chests     상자 열기(하루 3번, 10분에 한 번) → 나온 모자 또는 꽝
POST /me/wardrobe/welcome    첫 로그인 보상(수박) 받기(계정마다 한 번)
PUT  /me/wardrobe/equipped   {key} 모자 쓰기(가진 것만), null = 벗기
"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import require_csrf_header, require_member
from app.db.session import get_session
from app.models.auth import User
from app.schemas.wardrobe import ChestOut, EquipIn, WardrobeOut
from app.services import wardrobe as svc

router = APIRouter(tags=["wardrobe"])
Session = Annotated[AsyncSession, Depends(get_session)]
Member = Annotated[User, Depends(require_member)]


@router.get("/me/wardrobe", response_model=WardrobeOut)
async def get_wardrobe(response: Response, session: Session, user: Member) -> WardrobeOut:
    response.headers["Cache-Control"] = "no-store"
    return await svc.get_wardrobe(session, user.id, datetime.now(UTC))


@router.post(
    "/me/wardrobe/chests", response_model=ChestOut, dependencies=[Depends(require_csrf_header)]
)
async def open_chest(response: Response, session: Session, user: Member) -> ChestOut:
    response.headers["Cache-Control"] = "no-store"
    return await svc.open_chest(session, user.id, datetime.now(UTC))


@router.post(
    "/me/wardrobe/welcome", response_model=ChestOut, dependencies=[Depends(require_csrf_header)]
)
async def claim_welcome(response: Response, session: Session, user: Member) -> ChestOut:
    response.headers["Cache-Control"] = "no-store"
    return await svc.claim_welcome(session, user.id, datetime.now(UTC))


@router.put(
    "/me/wardrobe/equipped", response_model=WardrobeOut, dependencies=[Depends(require_csrf_header)]
)
async def equip(body: EquipIn, response: Response, session: Session, user: Member) -> WardrobeOut:
    response.headers["Cache-Control"] = "no-store"
    return await svc.equip(session, user.id, body.key, datetime.now(UTC))
