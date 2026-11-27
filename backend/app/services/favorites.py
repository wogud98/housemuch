"""즐겨찾기(사용자 결정 2026-11-26): 단지·지역을 담아 두고 마이페이지에서 모아 본다."""

from dataclasses import asdict

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.repositories import favorites as repo
from app.schemas.favorites import FavoriteItem, FavoritesResponse, FavoriteTarget

MAX_FAVORITES = 100  # 한 사람당. 넘치면 오래된 것을 지우고 넣게 안내한다


class FavoriteLimitError(ConflictError):
    default_detail = f"즐겨찾기는 {MAX_FAVORITES}개까지예요. 안 보는 것을 지운 뒤 넣어 주세요."


class FavoriteTargetNotFoundError(NotFoundError):
    default_detail = "없는 단지·지역입니다"


async def list_favorites(session: AsyncSession, user_id: int) -> FavoritesResponse:
    rows = await repo.list_for_user(session, user_id)
    return FavoritesResponse(items=[FavoriteItem(**asdict(r)) for r in rows], limit=MAX_FAVORITES)


async def add_favorite(
    session: AsyncSession, user_id: int, target: FavoriteTarget
) -> FavoritesResponse:
    """넣고 새 목록을 돌려준다(화면은 이 목록 하나로 별표·마이페이지를 함께 맞춘다). 이미 있으면 그대로."""
    if target.complex_id is not None:
        if not await repo.complex_exists(session, target.complex_id):
            raise FavoriteTargetNotFoundError
    elif target.region_code is not None and not await repo.region_exists(
        session, target.region_code
    ):
        raise FavoriteTargetNotFoundError
    if await repo.count(session, user_id) >= MAX_FAVORITES:
        raise FavoriteLimitError
    await repo.add(session, user_id, complex_id=target.complex_id, region_code=target.region_code)
    await session.commit()
    return await list_favorites(session, user_id)


async def mark_seen(session: AsyncSession, user_id: int, favorite_id: int) -> FavoritesResponse:
    """즐겨찾기를 "지금 봄"으로 바꾸고 새 목록을 돌려준다(새 거래·신고가 표시가 사라짐).
    남의 것이거나 없는 id는 아무것도 하지 않는다(있는지 알려 주지 않음)."""
    await repo.mark_seen(session, user_id, favorite_id)
    await session.commit()
    return await list_favorites(session, user_id)


async def remove_favorite(
    session: AsyncSession, user_id: int, favorite_id: int
) -> FavoritesResponse:
    """지우고 새 목록을 돌려준다. 남의 것이거나 없는 id는 아무것도 하지 않는다(있는지 알려 주지 않음)."""
    await repo.remove(session, user_id, favorite_id)
    await session.commit()
    return await list_favorites(session, user_id)
