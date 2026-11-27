"""즐겨찾기(사용자 결정 2026-11-26): 단지·지역을 담아 두고 마이페이지에서 모아 본다."""

from dataclasses import asdict
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import KST
from app.core.errors import ConflictError, NotFoundError
from app.domain.favorite_news import news_for, windows
from app.domain.housing import prefix_length
from app.repositories import favorites as repo
from app.schemas.favorites import FavoriteItem, FavoriteNewsTrade, FavoritesResponse, FavoriteTarget

MAX_FAVORITES = 100  # 한 사람당. 넘치면 오래된 것을 지우고 넣게 안내한다


class FavoriteLimitError(ConflictError):
    default_detail = f"즐겨찾기는 {MAX_FAVORITES}개까지예요. 안 보는 것을 지운 뒤 넣어 주세요."


class FavoriteTargetNotFoundError(NotFoundError):
    default_detail = "없는 단지·지역입니다"


async def list_favorites(
    session: AsyncSession, user_id: int, now: datetime | None = None
) -> FavoritesResponse:
    """즐겨찾기 목록 + NEW(최근 하루 안에 올라온 거래 수)·신고가(최근 5주 거래일, domain/favorite_news)."""
    rows = await repo.list_for_user(session, user_id)
    now = now or datetime.now(UTC)
    seen_since, deal_since = windows(now, now.astimezone(KST).date())
    prefixes = {
        r.id: r.region_code[: prefix_length(r.level)]
        for r in rows
        if r.region_code is not None and r.level is not None
    }
    trades = await repo.recent_trades_for(
        session,
        [r.complex_id for r in rows if r.complex_id is not None],
        sorted(set(prefixes.values())),
        seen_since=seen_since,
        deal_since=deal_since,
    )
    news = {
        r.id: news_for(
            trades,
            seen_since=seen_since,
            deal_since=deal_since,
            complex_id=r.complex_id,
            region_prefix=prefixes.get(r.id),
        )
        for r in rows
    }
    # 보여 줄 거래만 단지 이름·면적·층을 한 번에 읽는다
    details = await repo.news_trade_rows(
        session, sorted({p.trade_id for n in news.values() for p in n.picks})
    )
    items = [
        FavoriteItem(
            **asdict(r),
            new_trades=news[r.id].new_trades,
            new_high=news[r.id].new_high,
            news=[
                FavoriteNewsTrade(
                    **{k: v for k, v in asdict(details[p.trade_id]).items() if k != "id"},
                    is_new=p.is_new,
                    is_high=p.is_high,
                )
                for p in news[r.id].picks
                if p.trade_id in details
            ],
        )
        for r in rows
    ]
    return FavoritesResponse(items=items, limit=MAX_FAVORITES)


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


async def remove_favorite(
    session: AsyncSession, user_id: int, favorite_id: int
) -> FavoritesResponse:
    """지우고 새 목록을 돌려준다. 남의 것이거나 없는 id는 아무것도 하지 않는다(있는지 알려 주지 않음)."""
    await repo.remove(session, user_id, favorite_id)
    await session.commit()
    return await list_favorites(session, user_id)
