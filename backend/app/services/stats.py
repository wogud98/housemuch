"""지도 색칠용 시세 조회 (use case)."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.color_scale import quantile_breaks
from app.domain.housing import HousingType, RegionLevel
from app.domain.loan_calc import area_prefixes
from app.domain.price_stats import default_base_ym
from app.repositories import price_stats as repo
from app.schemas.stats import AffordableResponse, AffordableValue, MapStatsResponse, RegionValue
from app.services.loan import load_rules

MIN_TRADES = 5  # 이보다 거래가 적으면 비율을 보여 주지 않는다(한두 건으로 0%·100%가 되는 것을 막음)


class NoStatsError(LookupError):
    """요청한 조건의 시세가 아직 없다."""


async def get_map_stats(
    session: AsyncSession,
    *,
    level: RegionLevel,
    housing_type: HousingType,
    base_ym: str | None,
    today: date | None = None,
) -> MapStatsResponse:
    # "이번 달"은 한국 시간 기준이다(서버는 UTC로 돈다).
    today = today or datetime.now(ZoneInfo("Asia/Seoul")).date()
    ym = base_ym or default_base_ym(await repo.list_base_yms(session), today)
    if ym is None:
        raise NoStatsError("계산된 시세가 없습니다.")

    rows = await repo.list_stats(session, level=level, housing_type=housing_type, base_ym=ym)
    # 단독·다가구는 전용면적이 없어 거래가 중위값으로 칠한다(ADR-0002).
    per_m2 = housing_type is not HousingType.DETACHED
    items = [
        RegionValue(
            code=r.region_code,
            value=r.median_per_m2 if per_m2 else r.median_price_krw,
            n=r.n,
            period_months=r.period_months,
            high_dispersion=r.is_high_dispersion,
        )
        for r in rows
    ]
    values = [i.value for i in items if i.value is not None]
    return MapStatsResponse(
        base_ym=ym,
        level=level,
        housing_type=housing_type,
        metric="median_per_m2" if per_m2 else "median_price_krw",
        breaks=quantile_breaks(values),
        items=items,
    )


async def get_affordable(
    session: AsyncSession,
    *,
    level: RegionLevel,
    housing_type: HousingType,
    max_price: dict[str, int],
    min_area_m2: int | None = None,
    base_ym: str | None = None,
    today: date | None = None,
) -> AffordableResponse:
    """지역마다 최근 12개월 거래 중 최대 집값 이하 거래 비율("살 수 있는 곳" 히트맵).

    최대 집값은 구분(규제지역·수도권·지방)마다 화면이 대출 계산기로 구해 넘긴다. 구분 판정은 규칙 파일 그대로.
    축소해 볼 때 지역 중위값 하나로 판정하면 안쪽의 살 수 있는 동네가 가려지는 문제를 막는다(사용자 결정 2026-11-24).
    """
    today = today or datetime.now(ZoneInfo("Asia/Seoul")).date()
    ym = base_ym or default_base_ym(await repo.list_base_yms(session), today)
    if ym is None:
        raise NoStatsError("계산된 시세가 없습니다.")
    regulated, capital = area_prefixes(load_rules(), today)
    rows = await repo.count_affordable(
        session,
        level=level,
        housing_type=housing_type,
        base_ym=ym,
        regulated_prefixes=regulated,
        capital_prefixes=capital,
        max_price=max_price,
        min_area_m2=min_area_m2,
    )
    items = [
        AffordableValue(
            code=code, n=n, inside=inside, share=round(inside / n, 4) if n >= MIN_TRADES else None
        )
        for code, n, inside in rows
    ]
    return AffordableResponse(
        base_ym=ym, level=level, housing_type=housing_type, min_trades=MIN_TRADES, items=items
    )
