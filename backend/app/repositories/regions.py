"""행정구역 테이블 읽기·쓰기."""

from collections.abc import Sequence

from sqlalchemy import exists, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.domain.housing import RegionLevel
from app.domain.regions import RegionIndex, RegionRow
from app.models import Region

# asyncpg는 한 문장에 넣을 수 있는 값 개수에 한도(32767)가 있어 나눠서 넣는다. 행당 값 5개.
_BATCH = 5000


async def upsert_regions(
    session: AsyncSession, rows: Sequence[tuple[str, RegionLevel, str, str, str | None]]
) -> int:
    """(code, level, name, full_name, parent_code) 목록을 저장한다. 같은 코드는 새 값으로 덮어쓴다.

    부모 지역이 먼저 들어가야 외래키(parent_code)가 맞으므로, 호출하는 쪽이 상위 단계부터 정렬해 넘긴다.
    """
    for i in range(0, len(rows), _BATCH):
        chunk = rows[i : i + _BATCH]
        stmt = insert(Region).values(
            [
                {"code": c, "level": lv, "name": n, "full_name": f, "parent_code": p}
                for c, lv, n, f, p in chunk
            ]
        )
        stmt = stmt.on_conflict_do_update(
            index_elements=["code"],
            set_={
                "level": stmt.excluded.level,
                "name": stmt.excluded.name,
                "full_name": stmt.excluded.full_name,
                "parent_code": stmt.excluded.parent_code,
            },
        )
        await session.execute(stmt)
    return len(rows)


async def load_region_index(session: AsyncSession) -> RegionIndex:
    rows = await session.execute(select(Region.code, Region.full_name))
    return RegionIndex(RegionRow(code, full_name) for code, full_name in rows)


async def list_trade_sigungu_codes(session: AsyncSession) -> list[str]:
    """실거래 API에 넣을 시·군·구 코드 5자리 목록.

    읍·면·동을 직접 거느린 시·군·구만 고른다. 구가 있는 시(예: 수원시 41110)는 빼고 그 아래 구
    (장안구 41111 등)를 넣는다. 실거래 API는 구 코드로 요청해야 하기 때문이다.
    """
    child = aliased(Region)
    stmt = (
        select(Region.code)
        .where(
            Region.level == RegionLevel.SIGUNGU,
            exists().where(child.parent_code == Region.code, child.level == RegionLevel.DONG),
        )
        .order_by(Region.code)
    )
    return [code[:5] for code in (await session.scalars(stmt)).all()]


async def get_region(session: AsyncSession, code: str) -> Region | None:
    return await session.get(Region, code)


async def upsert_region_geoms(
    session: AsyncSession, rows: Sequence[tuple[str, RegionLevel, str, str]]
) -> int:
    """(code, level, name, GeoJSON 문자열) 목록으로 경계를 저장한다.

    이미 있는 지역은 경계(geom)만 바꾸고 이름은 그대로 둔다(이름은 법정동코드 API가 기준).
    목록에 없던 지역(예: 시·도 행이 없는 세종 3600000000)은 이름과 함께 새로 넣는다.
    """
    batch = 200  # 경계 GeoJSON이 커서 한 문장에 너무 많이 넣지 않는다
    for i in range(0, len(rows), batch):
        chunk = rows[i : i + batch]
        stmt = insert(Region).values(
            [
                {
                    "code": code,
                    "level": level,
                    "name": name,
                    "full_name": name,
                    # ST_GeomFromGeoJSON: GeoJSON → PostGIS 도형.
                    # ST_MakeValid: 원천 경계 중 44개가 자기 교차 등 형태 오류가 있어(2026-11-19 확인) 바로잡는다.
                    #   오류가 있으면 "이 점이 어느 동에 속하나" 같은 공간 질의가 실패하거나 틀린 답을 낸다.
                    # ST_CollectionExtract(…, 3): 바로잡는 과정에서 생길 수 있는 선·점을 버리고 면(3)만 남긴다.
                    # ST_Multi: 단일 폴리곤도 MultiPolygon으로 맞춘다(컬럼 타입).
                    "geom": func.ST_Multi(
                        func.ST_CollectionExtract(
                            func.ST_MakeValid(
                                func.ST_SetSRID(func.ST_GeomFromGeoJSON(geojson), 4326)
                            ),
                            3,
                        )
                    ),
                }
                for code, level, name, geojson in chunk
            ]
        )
        stmt = stmt.on_conflict_do_update(
            index_elements=["code"], set_={"geom": stmt.excluded.geom}
        )
        await session.execute(stmt)
    return len(rows)


# 경계선 단순화 허용 오차(도). 약 5m: 화면 테두리 애니메이션용이라 이 정도면 충분하고 응답이 작아진다.
OUTLINE_TOLERANCE_DEG = 0.00005


async def region_outline_geojson(session: AsyncSession, code: str) -> str | None:
    """지역 경계선(테두리만)을 GeoJSON 문자열로. 경계가 없는 지역(리 등)은 None."""
    # 고리 방향을 경위도 기준 반시계(= 화면 기준 시계)로 맞춘다: 화면이 선택 테두리를 "진행 방향 오른쪽 = 안쪽"으로
    # 밀어 그리기 때문(지도 타일의 바깥 고리 방향과 같게)
    geom = func.ST_Boundary(
        func.ST_ForcePolygonCCW(
            func.ST_SimplifyPreserveTopology(Region.geom, OUTLINE_TOLERANCE_DEG)
        )
    )
    stmt = select(func.ST_AsGeoJSON(geom, 6)).where(Region.code == code, Region.geom.is_not(None))
    return await session.scalar(stmt)
