"""섬 지역 선택 테두리(사용자 요청 2026-11-24): 가장 축소된 벌(z0)의 2km 닫기가 섬 사이 바다까지 메우면 한 단계 세밀한 벌(z9)로."""

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.housing import RegionLevel
from app.models import Region
from app.repositories.regions import build_outlines


def _squares(n: int, size: float, gap: float) -> str:
    """경도 126°, 위도 34.5° 근처에 size(도) 정사각형 섬을 gap(도) 간격으로 n×n개."""
    polys = []
    for i in range(n):
        for j in range(n):
            x, y = 126 + i * (size + gap), 34.5 + j * (size + gap)
            polys.append(f"(({x} {y},{x + size} {y},{x + size} {y + size},{x} {y + size},{x} {y}))")
    return f"SRID=4326;MULTIPOLYGON({','.join(polys)})"


async def test_island_region_uses_finer_outline_but_mainland_keeps_closed_one(
    session: AsyncSession,
) -> None:
    session.add_all(
        [
            # 섬 9개(약 500m 크기, 약 1.4km 간격): 2km 닫기면 바다까지 한 덩어리가 된다
            Region(
                code="4691000000",
                level=RegionLevel.SIGUNGU,
                name="섬군",
                full_name="섬군",
                geom=func.ST_GeomFromEWKT(_squares(3, 0.005, 0.015)),
            ),
            # 육지 한 덩어리(약 10km)
            Region(
                code="4692000000",
                level=RegionLevel.SIGUNGU,
                name="뭍군",
                full_name="뭍군",
                geom=func.ST_GeomFromEWKT(_squares(1, 0.1, 0)),
            ),
        ]
    )
    await session.flush()
    assert await build_outlines(session, ["4691000000", "4692000000"]) == 2
    rows: dict[str, Any] = dict(
        (
            await session.execute(
                select(Region.code, Region.outline).where(
                    Region.code.in_(["4691000000", "4692000000"])
                )
            )
        ).all()
    )
    island, land = rows["4691000000"], rows["4692000000"]
    assert island["z0"] == island["z9"]  # 섬 지역: 바다를 감싸는 대신 섬 윤곽이 살아 있는 벌
    assert len(island["z0"]["coordinates"]) == 9  # 섬마다 고리
    assert land["z0"]["type"] == "LineString"  # 육지는 닫은 바깥 경계 그대로(고리 하나)
    assert land["z0"] != land["orig"]  # 원본이 아니라 단순화·닫기를 한 벌
