"""즐겨찾기 저장소: 사용자별 단지·지역 즐겨찾기(app/models/favorites.py)."""

from dataclasses import dataclass
from datetime import date, datetime

from sqlalchemy import Select, and_, delete, func, literal, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.housing import HousingType, RegionLevel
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
