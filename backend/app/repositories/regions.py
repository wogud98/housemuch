"""행정구역 테이블 읽기·쓰기."""

from collections.abc import Sequence
from typing import Any

from sqlalchemy import case, cast, exists, func, literal, literal_column, select, update
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.elements import ColumnElement

from app.domain.housing import RegionLevel
from app.domain.outlines import ISLAND_AREA_RATIO, ORIGINAL_TOLERANCE_DEG, OUTLINE_LODS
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


async def dong_codes_under(session: AsyncSession, full_name: str) -> list[str]:
    """이 지역(전체 이름) 안의 읍·면·동 코드. 구가 있는 시의 구는 시 코드 앞자리와 달라(수원시 41110 → 장안구 41111)
    코드 대신 전체 이름("경기도 수원시 …")으로 고른다."""
    rows = await session.scalars(
        select(Region.code)
        .where(Region.level == RegionLevel.DONG, Region.full_name.startswith(f"{full_name} "))
        .order_by(Region.code)
    )
    return list(rows)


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


def _lines_cte(where: Any) -> Any:
    """지역마다 확대 단계별 테두리 선을 한 번씩만 계산한 표(MATERIALIZED: 아래에서 여러 번 써도 다시 계산 안 함).
    수치는 domain/outlines.py, 계산은 DB 함수 hm_outline."""
    cols: list[Any] = [Region.code, func.ST_Area(Region.geom).label("area")]
    for lod in OUTLINE_LODS:
        if lod.original:
            # 처음 방식: 원본 경계를 그대로 따라 그림(섬·구멍 경계 모두). 고리 방향만 통일(경위도 기준 반시계)
            line = func.ST_Boundary(
                func.ST_ForcePolygonCCW(
                    func.ST_SimplifyPreserveTopology(Region.geom, ORIGINAL_TOLERANCE_DEG)
                )
            )
        else:
            line = func.hm_outline(
                Region.geom, lod.pre_simplify_m, lod.close_m, lod.post_simplify_m
            )
        cols.append(line.label(lod.name))
    return (
        select(*cols)
        .where(Region.geom.is_not(None), where)
        .cte("outline_lines")
        .prefix_with("MATERIALIZED")
    )


def _outline_object(lines: Any) -> Any:
    """네 벌을 한 JSON으로: {"z0": GeoJSON 선, "z9": …}.
    섬 지역(닫은 테두리가 실제 면적의 ISLAND_AREA_RATIO배 초과)은 island_fallback 벌을 대신 넣는다."""
    args: list[Any] = []
    for lod in OUTLINE_LODS:
        chosen: Any = lines.c[lod.name]
        if lod.island_fallback:
            enclosed = func.ST_Area(func.ST_BuildArea(chosen))
            chosen = case(
                (
                    enclosed > lines.c.area * ISLAND_AREA_RATIO,
                    lines.c[lod.island_fallback],
                ),
                else_=chosen,
            )
        args += [literal(lod.name), cast(func.ST_AsGeoJSON(chosen, 5), JSONB)]
    return func.jsonb_build_object(*args)


async def build_outlines(session: AsyncSession, codes: Sequence[str]) -> int:
    """지역들의 선택 테두리 네 벌을 계산해 regions.outline에 저장한다(미리 한 번, build-outlines 명령)."""
    lines = _lines_cte(Region.code.in_(list(codes)))
    stmt = (
        update(Region)
        .where(Region.code == lines.c.code)
        .values(outline=_outline_object(lines))
        .add_cte(lines)
    )
    result = await session.execute(stmt)
    return int(getattr(result, "rowcount", 0) or 0)


async def codes_with_geom(session: AsyncSession, missing_only: bool) -> list[str]:
    stmt = select(Region.code).where(Region.geom.is_not(None)).order_by(Region.level, Region.code)
    if missing_only:
        stmt = stmt.where(Region.outline.is_(None))
    return list((await session.scalars(stmt)).all())


async def region_outline(session: AsyncSession, code: str) -> dict[str, Any] | None:
    """저장된 네 벌. 아직 계산 전이면 그 자리에서 계산한다(저장은 build-outlines가). 경계가 없으면 None."""
    row = (
        await session.execute(
            select(Region.outline, Region.geom.is_not(None)).where(Region.code == code)
        )
    ).one_or_none()
    if row is None or not row[1]:
        return None
    if row[0] is not None:
        return dict(row[0])
    lines = _lines_cte(Region.code == code)
    live = await session.scalar(select(_outline_object(lines)).select_from(lines))
    return dict(live) if live else None


async def union_outline_geojson(
    session: AsyncSession, codes: Sequence[str], tolerance_m: float
) -> str | None:
    """여러 지역을 합친 바깥 경계(GeoJSON 선). 서로 맞닿은 지역 사이 선은 없어진다(대출 규제지역 표기용)."""
    if not codes:
        return None
    # 맞닿은 시군구 사이 미세한 틈이 구멍·조각선(739개, 126KB)으로 남아, 선택 테두리와 같은 정리 함수(hm_outline)로
    # 틈을 메우고 바깥 고리만 남긴다(먼저 단순화 20m → 닫기 100m → 다시 단순화). 결과: 선 하나, 약 25KB
    line = func.hm_outline(func.ST_Union(Region.geom), 20, 100, tolerance_m)
    stmt = select(func.ST_AsGeoJSON(line, 5)).where(
        Region.code.in_(list(codes)), Region.geom.is_not(None)
    )
    result = await session.scalar(stmt)
    return str(result) if result else None


async def label_points(
    session: AsyncSession, level: RegionLevel
) -> list[tuple[str, str, str, str]]:
    """지역마다 이름을 하나만 띄울 지점: (코드, 이름, 전체 이름, 점 GeoJSON). 시·도·시·군·구·동 모두.

    도형 안에서 가장 넓게 여유가 있는 곳(가장 큰 내접원의 중심)이라 좁고 긴 동도 글자가 경계 안에 놓인다.
    """
    # 결과 묶음의 center 칸을 꺼내는 문법이라 SQL 글로 쓴다(값을 넣지 않는 고정 글)
    center: ColumnElement[str] = literal_column(
        "ST_AsGeoJSON((ST_MaximumInscribedCircle(regions.geom)).center, 6)"
    )
    stmt = (
        select(Region.code, Region.name, Region.full_name, center)
        .where(Region.level == level, Region.geom.is_not(None))
        .order_by(Region.code)
    )
    return [(c, n, f, g) for c, n, f, g in (await session.execute(stmt)).all()]
