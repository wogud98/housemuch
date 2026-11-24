"""시세 집계에 필요한 DB 읽기·쓰기."""

from collections.abc import Sequence
from datetime import date
from typing import Any

from sqlalchemy import case, false, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.housing import HousingType, RegionLevel, code_range, prefix_length
from app.domain.price_stats import PERIOD_STEPS_MONTHS, RegionStat, TradeForStats, parse_base_ym
from app.models import PriceStat, Trade


def window_start(base_ym: str) -> date:
    """집계에 필요한 가장 이른 날짜(가장 긴 기간 12개월의 첫날)."""
    idx = parse_base_ym(base_ym) - PERIOD_STEPS_MONTHS[-1] + 1
    return date(idx // 12, idx % 12 + 1, 1)


def window_end_exclusive(base_ym: str) -> date:
    idx = parse_base_ym(base_ym) + 1
    return date(idx // 12, idx % 12 + 1, 1)


async def list_sido_prefixes(session: AsyncSession, base_ym: str) -> list[str]:
    """기간 안에 거래가 있는 시·도 코드 앞 2자리 목록. 시·도별로 나눠 처리하는 데 쓴다."""
    # 식에 이름(label)을 붙여 그 이름으로 정렬한다. 같은 식을 두 번 쓰면 PostgreSQL이
    # "SELECT DISTINCT의 ORDER BY는 선택 목록에 있어야 한다"는 오류를 낸다(파라미터가 따로 붙기 때문).
    sido = func.left(Trade.region_code, 2).label("sido")
    stmt = (
        select(sido)
        .where(
            Trade.deal_date >= window_start(base_ym),
            Trade.deal_date < window_end_exclusive(base_ym),
        )
        .distinct()
        .order_by(sido)
    )
    return list((await session.scalars(stmt)).all())


async def fetch_trades_for_stats(
    session: AsyncSession, base_ym: str, sido_prefix: str
) -> list[TradeForStats]:
    """한 시·도의 최근 12개월 거래를 집계용 값 객체로 읽는다.

    필요한 컬럼만 골라 읽는다. ORM 객체 전체를 만들면 메모리를 몇 배 더 쓴다.
    """
    stmt = select(
        Trade.region_code,
        Trade.housing_type,
        Trade.deal_date,
        Trade.price_krw,
        Trade.area_m2,
        Trade.canceled,
    ).where(
        Trade.region_code.between(*code_range(sido_prefix)),
        Trade.deal_date >= window_start(base_ym),
        Trade.deal_date < window_end_exclusive(base_ym),
    )
    rows = await session.execute(stmt)
    return [TradeForStats(*row) for row in rows]


async def upsert_price_stats(session: AsyncSession, stats: Sequence[RegionStat]) -> int:
    """집계 결과를 저장한다. 같은 (지역, 유형, 기준 월)이 있으면 새 값으로 덮어쓴다."""
    if not stats:
        return 0
    values = [
        {
            "region_code": s.region_code,
            "housing_type": s.housing_type,
            "base_ym": s.base_ym,
            "level": s.level,
            "period_months": s.period_months,
            "n": s.n,
            "median_price_krw": s.median_price_krw,
            "median_per_m2": s.median_per_m2,
            "cv": s.cv,
            "min_price_krw": s.min_price_krw,
            "max_price_krw": s.max_price_krw,
        }
        for s in stats
    ]
    stmt = insert(PriceStat).values(values)
    updatable = {
        k: stmt.excluded[k]
        for k in values[0]
        if k not in ("region_code", "housing_type", "base_ym")
    }
    stmt = stmt.on_conflict_do_update(
        index_elements=["region_code", "housing_type", "base_ym"],
        set_={**updatable, "computed_at": func.now()},
    )
    await session.execute(stmt)
    return len(values)


async def list_base_yms(session: AsyncSession) -> list[str]:
    """계산된 기준 월 목록(오름차순)."""
    return list(
        (
            await session.scalars(select(PriceStat.base_ym).distinct().order_by(PriceStat.base_ym))
        ).all()
    )


async def list_stats(
    session: AsyncSession, *, level: RegionLevel, housing_type: HousingType, base_ym: str
) -> list[RegionStat]:
    rows = (
        await session.scalars(
            select(PriceStat)
            .where(
                PriceStat.level == level,
                PriceStat.housing_type == housing_type,
                PriceStat.base_ym == base_ym,
            )
            .order_by(PriceStat.region_code)
        )
    ).all()
    return [
        RegionStat(
            region_code=r.region_code,
            level=r.level,
            housing_type=r.housing_type,
            base_ym=r.base_ym,
            period_months=r.period_months,
            n=r.n,
            median_price_krw=r.median_price_krw,
            median_per_m2=r.median_per_m2,
            cv=float(r.cv) if r.cv is not None else None,
            min_price_krw=r.min_price_krw,
            max_price_krw=r.max_price_krw,
        )  # fmt: skip
        for r in rows
    ]


async def list_region_stats(
    session: AsyncSession, *, region_code: str, housing_type: HousingType
) -> list[RegionStat]:
    """한 지역·한 유형의 기준 월별 시세(오래된 달부터). 추이 그래프용."""
    rows = (
        await session.scalars(
            select(PriceStat)
            .where(PriceStat.region_code == region_code, PriceStat.housing_type == housing_type)
            .order_by(PriceStat.base_ym)
        )
    ).all()
    return [
        RegionStat(
            region_code=r.region_code,
            level=r.level,
            housing_type=r.housing_type,
            base_ym=r.base_ym,
            period_months=r.period_months,
            n=r.n,
            median_price_krw=r.median_price_krw,
            median_per_m2=r.median_per_m2,
            cv=float(r.cv) if r.cv is not None else None,
            min_price_krw=r.min_price_krw,
            max_price_krw=r.max_price_krw,
        )  # fmt: skip
        for r in rows
    ]


async def count_affordable(
    session: AsyncSession,
    *,
    level: RegionLevel,
    housing_type: HousingType,
    base_ym: str,
    regulated_prefixes: Sequence[str],
    capital_prefixes: Sequence[str],
    max_price: dict[str, int],
    min_area_m2: int | None = None,
) -> list[tuple[str, int, int]]:
    """지역마다 (코드, 최근 12개월 유효 거래 수, 그중 최대 집값 이하 거래 수).

    최대 집값은 거래가 난 동네의 구분(규제지역·수도권·지방, loan_calc.classify_area와 같은 판정)으로 고른다.
    취소된 거래는 뺀다(시세 집계와 같은 기준). min_area_m2가 있으면 그 면적 이상 거래만 센다
    (전용면적이 없는 단독·다가구는 연면적으로).
    """

    def starts(prefixes: Sequence[str]) -> Any:
        return or_(false(), *[Trade.region_code.startswith(p) for p in prefixes])

    limit = case(
        (starts(regulated_prefixes), max_price["regulated"]),
        (starts(capital_prefixes), max_price["capital"]),
        else_=max_price["local"],
    )
    code = func.rpad(func.left(Trade.region_code, prefix_length(level)), 10, "0").label("code")
    stmt = (
        select(
            code,
            func.count(),
            func.count().filter(Trade.price_krw <= limit),
        )
        .where(
            Trade.housing_type == housing_type,
            Trade.canceled.is_(False),
            Trade.deal_date >= window_start(base_ym),
            Trade.deal_date < window_end_exclusive(base_ym),
            *(
                [func.coalesce(Trade.area_m2, Trade.total_floor_area_m2) >= min_area_m2]
                if min_area_m2
                else []
            ),
        )
        .group_by(code)
    )
    return [(str(c), int(n), int(i)) for c, n, i in (await session.execute(stmt)).all()]
