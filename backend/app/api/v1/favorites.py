"""즐겨찾기 API(로그인·첫 동의를 마친 사용자만, 바꾸는 요청은 CSRF 헤더 필요).

GET    /me/favorites        내 즐겨찾기 목록(최근에 넣은 것부터)
POST   /me/favorites        {complex_id} 또는 {region_code} 넣기 → 새 목록
DELETE /me/favorites/{id}   지우기 → 새 목록
POST   /me/favorites/{id}/seen  "지금 봄"(새 거래·신고가 표시 지우기) → 새 목록
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import require_csrf_header, require_member
from app.db.session import get_session
from app.models.auth import User
from app.schemas.favorites import FavoritesResponse, FavoriteTarget
from app.services import favorites as svc

router = APIRouter(tags=["favorites"])


@router.get("/me/favorites", response_model=FavoritesResponse)
async def list_favorites(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    user: Annotated[User, Depends(require_member)],
) -> FavoritesResponse:
    response.headers["Cache-Control"] = (
        "no-store"  # 사람마다 다르다(CloudFront·브라우저가 담아 두지 않게)
    )
    return await svc.list_favorites(session, user.id)


@router.post(
    "/me/favorites", response_model=FavoritesResponse, dependencies=[Depends(require_csrf_header)]
)
async def add_favorite(
    target: FavoriteTarget,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    user: Annotated[User, Depends(require_member)],
) -> FavoritesResponse:
    response.headers["Cache-Control"] = "no-store"
    return await svc.add_favorite(session, user.id, target)


@router.post(
    "/me/favorites/{favorite_id}/seen",
    response_model=FavoritesResponse,
    dependencies=[Depends(require_csrf_header)],
)
async def mark_favorite_seen(
    favorite_id: int,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    user: Annotated[User, Depends(require_member)],
) -> FavoritesResponse:
    response.headers["Cache-Control"] = "no-store"
    return await svc.mark_seen(session, user.id, favorite_id)


@router.delete(
    "/me/favorites/{favorite_id}",
    response_model=FavoritesResponse,
    dependencies=[Depends(require_csrf_header)],
)
async def remove_favorite(
    favorite_id: int,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    user: Annotated[User, Depends(require_member)],
) -> FavoritesResponse:
    response.headers["Cache-Control"] = "no-store"
    return await svc.remove_favorite(session, user.id, favorite_id)
