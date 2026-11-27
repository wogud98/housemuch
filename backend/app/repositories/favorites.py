"""즐겨찾기 저장소: 사용자별 단지·지역 즐겨찾기(app/models/favorites.py)."""

from dataclasses import dataclass, replace
from datetime import date, datetime

from sqlalchemy import Select, and_, delete, func, literal, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.selectable import ScalarSelect

from app.core.clock import KST
from app.domain.housing import HousingType, RegionLevel, code_prefix, code_range
from app.domain.trade_news import news_cutoff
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
    new_trades: int = 0  # 마지막으로 본 뒤 들어온 거래 수(domain/trade_news)
    new_highs: int = 0  # 그중 신고가 수


@dataclass(frozen=True)
class FavoriteNews:
    new_trades: int
    new_highs: int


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
        # 넣는 순간을 "본 때"로(이미 있던 거래는 새 거래가 아님)
        .values(
            user_id=user_id,
            complex_id=complex_id,
            region_code=region_code,
            seen_trade_id=_max_trade_id(),
        )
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


def _max_trade_id() -> ScalarSelect[int | None]:
    return select(func.max(Trade.id)).scalar_subquery()


async def mark_seen(session: AsyncSession, user_id: int, favorite_id: int) -> bool:
    """자기 즐겨찾기를 "지금 봄"으로(새 거래·신고가 표시가 사라짐). 남의 id면 아무것도 안 함 → False."""
    result = await session.execute(
        update(Favorite)
        .where(Favorite.id == favorite_id, Favorite.user_id == user_id)
        .values(seen_trade_id=_max_trade_id(), seen_at=func.now())
        .returning(Favorite.id)
    )
    return result.scalar_one_or_none() is not None


def _news_query(seen_trade_id: int | None, seen_at: datetime) -> Select[int, int]:
    """새 거래 수와 그중 신고가 수를 세는 질의(대상 조건은 부르는 쪽이 where로 붙인다).

    새 거래 = 본 때의 가장 큰 거래 id보다 큰 id, 취소 아님, 거래일이 본 날에서 신고 기한 이내(domain/trade_news).
    신고가 = 같은 단지·같은 전용면적, 취소 아닌 거래 중 그 거래일보다 앞선 거래의 최고가보다 비쌈
    (앞선 거래가 없으면 최고가가 NULL이라 비교가 참이 아니어서 세지 않는다 = 첫 거래는 신고가 아님).
    """
    prev = aliased(Trade)
    previous_max = (
        select(func.max(prev.price_krw))
        .where(
            prev.complex_id == Trade.complex_id,
            prev.area_m2 == Trade.area_m2,
            prev.canceled.is_(False),
            prev.deal_date < Trade.deal_date,
        )
        .correlate(Trade)
        .scalar_subquery()
    )
    return select(
        func.count(Trade.id),
        func.count(Trade.id).filter(Trade.complex_id.is_not(None), Trade.price_krw > previous_max),
    ).where(
        Trade.id > func.coalesce(literal(seen_trade_id), 0),
        Trade.canceled.is_(False),
        Trade.deal_date >= news_cutoff(seen_at.astimezone(KST).date()),
    )


async def news_for_user(session: AsyncSession, user_id: int) -> dict[int, FavoriteNews]:
    """즐겨찾기마다 새 거래·신고가 수. 단지는 단지 번호로, 지역은 지역 코드 범위로(인덱스를 타게 BETWEEN) 센다."""
    favs = (
        await session.execute(
            select(
                Favorite.id,
                Favorite.complex_id,
                Favorite.region_code,
                Favorite.seen_trade_id,
                Favorite.seen_at,
            ).where(Favorite.user_id == user_id)
        )
    ).all()
    out: dict[int, FavoriteNews] = {}
    for f in favs:
        q = _news_query(f.seen_trade_id, f.seen_at)
        if f.complex_id is not None:
            q = q.where(Trade.complex_id == f.complex_id)
        elif f.region_code is not None:
            # 지역 집계 인덱스(유형, 지역, 거래일)를 타도록 유형을 모두 적고 코드 범위로
            q = q.where(
                Trade.housing_type.in_(list(HousingType)),
                Trade.region_code.between(*code_range(code_prefix(f.region_code))),
            )
        else:
            continue
        n, highs = (await session.execute(q)).one()
        out[f.id] = FavoriteNews(new_trades=int(n), new_highs=int(highs))
    return out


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
    news = await news_for_user(session, user_id)
    rows = [
        replace(r, new_trades=news[r.id].new_trades, new_highs=news[r.id].new_highs)
        if r.id in news
        else r
        for r in rows
    ]
    # 같은 시각(한 트랜잭션 안 now()는 같다)이면 나중에 넣은 것(id가 큰 것)이 먼저
    return sorted(rows, key=lambda r: (r.created_at, r.id), reverse=True)


async def complex_exists(session: AsyncSession, complex_id: int) -> bool:
    return await session.scalar(select(literal(True)).where(Complex.id == complex_id)) is not None


async def region_exists(session: AsyncSession, code: str) -> bool:
    return await session.scalar(select(literal(True)).where(Region.code == code)) is not None
