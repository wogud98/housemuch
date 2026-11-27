"""즐겨찾기 저장소: 사용자별 단지·지역 즐겨찾기(app/models/favorites.py)."""

from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from sqlalchemy import Select, and_, delete, func, literal, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.domain.favorite_news import RecentTrade
from app.domain.housing import HousingType, RegionLevel, code_range
from app.models.favorites import Favorite
from app.models.real_estate import Complex, Region, Trade


@dataclass(frozen=True)
class FavoriteRow:
    id: int
    complex_id: int | None
    region_code: str | None
    name: str
    place: str  # 단지: 소속 지역 전체 이름, 지역: 자기 전체 이름
    housing_type: HousingType | None  # 단지만
    level: RegionLevel | None  # 지역만
    last_deal_date: date | None  # 단지만: 가장 최근 거래(취소 제외)
    last_price_krw: int | None
    created_at: datetime


async def count(session: AsyncSession, user_id: int) -> int:
    return int(await session.scalar(select(func.count()).where(Favorite.user_id == user_id)) or 0)


async def add(
    session: AsyncSession,
    user_id: int,
    *,
    complex_id: int | None = None,
    region_code: str | None = None,
) -> int:
    """넣고 id를 돌려준다. 이미 있으면 그 id(같은 대상을 두 번 눌러도 하나)."""
    stmt = (
        insert(Favorite)
        .values(user_id=user_id, complex_id=complex_id, region_code=region_code)
        .on_conflict_do_nothing()
        .returning(Favorite.id)
    )
    new_id = await session.scalar(stmt)
    if new_id is not None:
        return int(new_id)
    target = (
        Favorite.complex_id == complex_id
        if complex_id is not None
        else Favorite.region_code == region_code
    )
    return int(
        await session.scalar(select(Favorite.id).where(Favorite.user_id == user_id, target)) or 0
    )


async def remove(session: AsyncSession, user_id: int, favorite_id: int) -> bool:
    """자기 즐겨찾기만 지운다(남의 id면 지운 것 없음 → False)."""
    result = await session.execute(
        delete(Favorite)
        .where(Favorite.id == favorite_id, Favorite.user_id == user_id)
        .returning(Favorite.id)
    )
    return result.scalar_one_or_none() is not None


def _complex_rows(user_id: int) -> Select[tuple[object, ...]]:
    last = (
        select(Trade.deal_date, Trade.price_krw)
        .where(Trade.complex_id == Favorite.complex_id, Trade.canceled.is_(False))
        .order_by(Trade.deal_date.desc(), Trade.id.desc())
        .limit(1)
        .lateral("last")
    )
    return (
        select(
            Favorite.id,
            Favorite.complex_id,
            literal(None).label("region_code"),
            Complex.name,
            func.coalesce(Region.full_name, "").label("place"),
            Complex.housing_type,
            literal(None).label("level"),
            last.c.deal_date,
            last.c.price_krw,
            Favorite.created_at,
        )
        .join(Complex, Complex.id == Favorite.complex_id)
        .outerjoin(Region, Region.code == Complex.region_code)
        .outerjoin(last, literal(True))
        .where(Favorite.user_id == user_id)
    )


async def list_for_user(session: AsyncSession, user_id: int) -> list[FavoriteRow]:
    """최근에 넣은 것부터. 단지는 가장 최근 거래 한 건을 함께."""
    complexes = (await session.execute(_complex_rows(user_id))).all()
    regions = (
        await session.execute(
            select(
                Favorite.id,
                Favorite.region_code,
                Region.name,
                Region.full_name,
                Region.level,
                Favorite.created_at,
            )
            .join(Region, and_(Region.code == Favorite.region_code))
            .where(Favorite.user_id == user_id)
        )
    ).all()
    rows = [
        FavoriteRow(
            id=r.id,
            complex_id=r.complex_id,
            region_code=None,
            name=r.name,
            place=r.place,
            housing_type=r.housing_type,
            level=None,
            last_deal_date=r.deal_date,
            last_price_krw=r.price_krw,
            created_at=r.created_at,
        )
        for r in complexes
    ] + [
        FavoriteRow(
            id=r.id,
            complex_id=None,
            region_code=r.region_code,
            name=r.name,
            place=r.full_name,
            housing_type=None,
            level=r.level,
            last_deal_date=None,
            last_price_krw=None,
            created_at=r.created_at,
        )
        for r in regions
    ]
    # 같은 시각(한 트랜잭션 안 now()는 같다)이면 나중에 넣은 것(id가 큰 것)이 먼저
    return sorted(rows, key=lambda r: (r.created_at, r.id), reverse=True)


async def complex_exists(session: AsyncSession, complex_id: int) -> bool:
    return await session.scalar(select(literal(True)).where(Complex.id == complex_id)) is not None


async def region_exists(session: AsyncSession, code: str) -> bool:
    return await session.scalar(select(literal(True)).where(Region.code == code)) is not None


async def recent_trades_for(
    session: AsyncSession,
    complex_ids: list[int],
    region_prefixes: list[str],
    *,
    seen_since: datetime,
    deal_since: date,
) -> list[RecentTrade]:
    """즐겨찾기 대상(단지·지역 앞자리)의 최근 거래(해제 제외, domain/favorite_news).

    두 번 나눠 읽는다(각자 맞는 색인): 올라온 지 하루 안(ix_trades_first_seen_at),
    거래일 5주 안 + 같은 단지·같은 전용면적에서 5주 안의 그 전 최고가(ix_trades_complex_area_date, 색인만 읽음).
    그 전 = 거래일이 앞이거나, 같은 날이면 먼저 넣은 것. 5주 밖 거래와는 비교하지 않는다(사용자 결정 2026-11-28)."""

    def targets(t: type[Trade]) -> list[Any]:
        conds: list[Any] = [
            and_(
                # 유형이 맨 앞인 색인(ix_trades_type_region_date)을 쓰려고 유형 전체를 조건에 둔다
                t.housing_type.in_(list(HousingType)),
                t.region_code.between(*code_range(p)),
            )
            for p in region_prefixes
        ]
        if complex_ids:
            conds.append(t.complex_id.in_(complex_ids))
        return conds

    if not targets(Trade):
        return []
    # 이 짧은 조회에는 JIT 준비가 실행보다 오래 걸린다(서울 전체 1.9초 → 끄면 0.45초, 로컬 480만 건, 2026-11-28).
    # 이 트랜잭션에서만 끈다
    await session.execute(text("SET LOCAL jit = off"))
    before = aliased(Trade)
    prev = (
        select(func.max(before.price_krw).label("prev_max"), func.count().label("prev_count"))
        .where(
            before.complex_id == Trade.complex_id,
            before.area_m2 == Trade.area_m2,
            before.deal_date <= Trade.deal_date,
            before.deal_date >= deal_since,
            before.canceled.is_(False),
            or_(before.deal_date < Trade.deal_date, before.id < Trade.id),
        )
        .lateral()
    )
    cols = (
        Trade.id,
        Trade.complex_id,
        Trade.region_code,
        Trade.first_seen_at,
        Trade.deal_date,
        Trade.price_krw,
    )
    new_rows = await session.execute(
        select(*cols, literal(None), literal(0)).where(
            Trade.first_seen_at >= seen_since, Trade.canceled.is_(False), or_(*targets(Trade))
        )
    )
    high_rows = await session.execute(
        select(*cols, prev.c.prev_max, prev.c.prev_count)
        .join(prev, literal(True))
        .where(
            Trade.deal_date >= deal_since,
            Trade.canceled.is_(False),
            Trade.complex_id.is_not(None),
            Trade.area_m2.is_not(None),
            or_(*targets(Trade)),
        )
    )
    # 둘 다에 든 거래는 한 번만(신고가 쪽 줄에 그 전 최고가가 있음)
    by_id = {r[0]: RecentTrade(*r) for r in new_rows.all()}
    by_id.update({r[0]: RecentTrade(*r) for r in high_rows.all()})
    return list(by_id.values())


@dataclass(frozen=True)
class NewsTradeRow:
    id: int
    complex_id: int | None
    complex_name: str | None
    housing_type: HousingType
    region_code: str
    deal_date: date
    price_krw: int
    area_m2: float | None
    floor: int | None


async def news_trade_rows(session: AsyncSession, ids: list[int]) -> dict[int, NewsTradeRow]:
    """보여 줄 거래(즐겨찾기 NEW·신고가)의 단지 이름·면적·층. 고른 몇 건만 읽는다."""
    if not ids:
        return {}
    rows = await session.execute(
        select(
            Trade.id,
            Trade.complex_id,
            Complex.name,
            Trade.housing_type,
            Trade.region_code,
            Trade.deal_date,
            Trade.price_krw,
            Trade.area_m2,
            Trade.floor,
        )
        .outerjoin(Complex, Complex.id == Trade.complex_id)
        .where(Trade.id.in_(ids))
    )
    return {
        r[0]: NewsTradeRow(*r[:7], float(r[7]) if r[7] is not None else None, r[8])
        for r in rows.all()
    }
