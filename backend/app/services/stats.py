"""지도 색칠용 시세 조회 (use case)."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.color_scale import quantile_breaks
from app.domain.housing import HousingType, RegionLevel
from app.repositories import price_stats as repo
from app.schemas.stats import MapStatsResponse, RegionValue


class NoStatsError(LookupError):
    """요청한 조건의 시세가 아직 없다."""


async def get_map_stats(
    session: AsyncSession,
    *,
    level: RegionLevel,
    housing_type: HousingType,
    base_ym: str | None,
) -> MapStatsResponse:
    ym = base_ym or await repo.latest_base_ym(session)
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
