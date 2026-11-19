"""검색 질의. 공백을 뺀 이름에 걸린 trigram 인덱스(ix_*_trgm)를 타도록 같은 식을 쓴다."""

from typing import Any

from sqlalchemy import func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.domain.housing import HousingType, RegionLevel
from app.models import Complex, Region


def _compact(column: Any) -> Any:
    # 마이그레이션의 인덱스 식 replace(col, ' ', '')와 똑같아야 인덱스를 쓴다.
    return func.replace(column, " ", "")


def _bbox(geom: Any) -> list[Any]:
    return [func.ST_XMin(geom), func.ST_YMin(geom), func.ST_XMax(geom), func.ST_YMax(geom)]


async def search_regions(session: AsyncSession, pattern: str, limit: int) -> list[tuple[Any, ...]]:
    """(code, level, name, full_name, xmin, ymin, xmax, ymax). 리는 지도 단위가 아니라 뺀다."""
    stmt = (
        select(Region.code, Region.level, Region.name, Region.full_name, *_bbox(Region.geom))
        .where(
            _compact(Region.full_name).ilike(pattern, escape="\\"),
            Region.level.in_([RegionLevel.SIDO, RegionLevel.SIGUNGU, RegionLevel.DONG]),
        )
        # 짧은 이름(더 정확히 맞은 것)부터 몇 개 넉넉히 가져오고, 순위는 서비스에서 다시 매긴다
        .order_by(func.length(Region.full_name), Region.code)
        .limit(limit * 4)
    )
    return [tuple(r) for r in (await session.execute(stmt)).all()]


async def search_complexes(
    session: AsyncSession, pattern: str, limit: int
) -> list[tuple[Any, ...]]:
    """(name, housing_type, dong_code, dong_full_name, xmin, ymin, xmax, ymax)."""
    dong = aliased(Region)
    dong_code = func.rpad(func.left(Complex.region_code, 8), 10, literal("0"))
    stmt = (
        select(Complex.name, Complex.housing_type, dong.code, dong.full_name, *_bbox(dong.geom))
        .join(dong, dong.code == dong_code)
        .where(_compact(Complex.name).ilike(pattern, escape="\\"))
        .order_by(func.length(Complex.name), Complex.name)
        .limit(limit * 4)
    )
    return [tuple(r) for r in (await session.execute(stmt)).all()]


HOUSING_LABEL = {
    HousingType.APARTMENT: "아파트",
    HousingType.OFFICETEL: "오피스텔",
    HousingType.ROW_HOUSE: "연립·다세대",
    HousingType.DETACHED: "단독·다가구",
}
