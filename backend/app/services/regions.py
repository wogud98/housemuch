"""동네 상세 조회 (use case): 추이, 최근 거래, 최고·최저."""

import logging
from datetime import date

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import today_kst
from app.core.errors import NotFoundError
from app.domain.housing import HousingType, RegionLevel, code_prefix, level_of
from app.domain.outlines import OUTLINE_LODS
from app.domain.price_stats import RegionStat, default_base_ym
from app.repositories import price_stats as stats_repo
from app.repositories import regions as region_repo
from app.repositories import trades as trade_repo
from app.schemas.regions import (
    OutlineLodItem,
    RegionDetailResponse,
    RegionOutlineResponse,
    TradeRow,
    TrendPoint,
)

logger = logging.getLogger(__name__)


class RegionNotFoundError(NotFoundError):
    """지역 코드가 없다."""


def _value(stat: RegionStat, per_m2: bool) -> int | None:
    return stat.median_per_m2 if per_m2 else stat.median_price_krw


async def get_region_detail(
    session: AsyncSession, *, code: str, housing_type: HousingType, today: date | None = None
) -> RegionDetailResponse:
    region = await region_repo.get_region(session, code)
    if region is None or level_of(code) is RegionLevel.RI:
        raise RegionNotFoundError(f"지역을 찾을 수 없습니다: {code}")

    per_m2 = housing_type is not HousingType.DETACHED  # 단독·다가구는 거래가 중위값(ADR-0002)
    stats = await stats_repo.list_region_stats(session, region_code=code, housing_type=housing_type)
    today = today or today_kst()
    latest_ym = default_base_ym([s.base_ym for s in stats], today)
    # 추이는 기본 기준 월까지만 보여 준다(이번 달은 신고가 덜 들어와 값이 불안정하다).
    shown = [s for s in stats if latest_ym is None or s.base_ym <= latest_ym]
    latest = next((s for s in shown if s.base_ym == latest_ym), None)

    trades = await trade_repo.recent_trades(
        session, code_prefix=code_prefix(code), housing_type=housing_type
    )
    prev = await trade_repo.previous_same_unit(
        session, [t for t, _, _ in trades]
    )  # 같은 면적·층 앞 거래
    return RegionDetailResponse(
        code=code,
        name=region.name,
        full_name=region.full_name,
        level=level_of(code),
        housing_type=housing_type,
        metric="median_per_m2" if per_m2 else "median_price_krw",
        trend=[
            TrendPoint(
                base_ym=s.base_ym, value=_value(s, per_m2), n=s.n, period_months=s.period_months
            )
            for s in shown
        ],
        latest=(
            TrendPoint(
                base_ym=latest.base_ym,
                value=_value(latest, per_m2),
                n=latest.n,
                period_months=latest.period_months,
            )
            if latest
            else None
        ),
        min_price_krw=latest.min_price_krw if latest else None,
        max_price_krw=latest.max_price_krw if latest else None,
        high_dispersion=bool(latest and latest.is_high_dispersion),
        recent_trades=[
            TradeRow(
                deal_date=t.deal_date,
                price_krw=t.price_krw,
                area_m2=float(t.area_m2) if t.area_m2 is not None else None,
                floor=t.floor,
                complex_name=cname,
                dong_name=dname,
                complex_id=t.complex_id,
                prev_price_krw=prev[t.id][0] if t.id in prev else None,
                prev_deal_date=prev[t.id][1] if t.id in prev else None,
            )
            for t, cname, dname in trades
        ],
    )


async def get_region_outline(
    session: AsyncSession, code: str, only: str | None = None
) -> RegionOutlineResponse:
    """선택 테두리 바깥 경계. only를 주면 그 한 벌만(화면이 지금 단계에 필요한 것만 받아 전송량을 줄인다)."""
    stored = await region_repo.region_outline(session, code)
    if stored is None:
        raise RegionNotFoundError(f"경계를 찾을 수 없습니다: {code}")
    lods = [
        OutlineLodItem(name=lod.name, min_zoom=lod.min_zoom, geometry=stored.get(lod.name))
        for lod in OUTLINE_LODS
        if only is None or lod.name == only
    ]
    return RegionOutlineResponse(code=code, lods=lods)


async def build_all_outlines(
    session: AsyncSession, *, missing_only: bool = False, batch: int = 200
) -> int:
    """전 지역 선택 테두리를 미리 계산해 저장(시·도 → 동 순). 경계를 새로 넣었을 때 한 번 돌린다."""
    codes = await region_repo.codes_with_geom(session, missing_only=missing_only)
    done = 0
    for i in range(0, len(codes), batch):
        done += await region_repo.build_outlines(session, codes[i : i + batch])
        await session.commit()
        logger.info("선택 테두리 %d/%d", min(i + batch, len(codes)), len(codes))
    return done
