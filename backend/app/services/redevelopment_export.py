"""정비구역 SHP → GeoJSON 줄 파일(지도 타일 재료). scripts/build-tiles.sh가 PMTiles로 만든다.

- 서울: 서울플랜+ UQ120(EPSG:5174, 단계 정보 있음).
- 서울 밖: 국토부 연속주제도 LSMD_CONT_UD602(정비구역)·UD603(재정비촉진지구), 시·도별 SHP(EPSG:5186, .prj로 확인).
  파일 이름에 든 UD602/UD603으로 종류를 나누고, 서울 행은 뺀다(domain/redevelopment.py).
- SHP 읽기: pyshp(순수 파이썬). 좌표 변환: PostGIS ST_Transform(→ 4326). 5174는 마트 좌표에서 OSM과 중앙값 32m로 검증.
  면적이 없는 연속주제도는 원래 좌표계(미터)에서 ST_Area로 구한다. DB에는 아무것도 저장하지 않는다.
"""

import json
from pathlib import Path
from typing import Any

import shapefile
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.redevelopment import (
    NATIONAL_MIN_AREA_M2,
    national_file,
    national_zone_properties,
    zone_properties,
)

_BATCH = 200
SEOUL_SRID = 5174
NATIONAL_SRID = 5186
# (GeoJSON 4326, 면적 ㎡). 두 좌표계 모두 미터 단위 평면이라 ST_Area가 곧 ㎡
_TRANSFORM = text(
    "SELECT ST_AsGeoJSON(ST_Transform(v, 4326), 6), round(ST_Area(v)) FROM ("
    " SELECT ST_SetSRID(ST_MakeValid(ST_GeomFromGeoJSON(g)), CAST(:srid AS int)) AS v, i"
    " FROM unnest(CAST(:gs AS text[])) WITH ORDINALITY AS t(g, i)) s ORDER BY i"
)

Zone = tuple[dict[str, Any], dict[str, Any], int]  # (지도 속성, 원래 좌표계 GeoJSON, SRID)


def _read(shp_path: Path, props_of: Any, srid: int, encoding: str = "cp949") -> list[Zone]:
    reader = shapefile.Reader(str(shp_path), encoding=encoding)
    names = [f[0] for f in reader.fields[1:]]
    out: list[Zone] = []
    for sr in reader.iterShapeRecords():
        props = props_of(dict(zip(names, sr.record, strict=True)))
        if props is None or not sr.shape.points:
            continue
        out.append((props, dict(sr.shape.__geo_interface__), srid))
    return out


def read_zones(shp_path: Path, encoding: str = "cp949") -> list[Zone]:
    """서울플랜+ 목록. 넣지 않을 구역(역세권 사업·준공 등)은 뺀다."""
    return _read(shp_path, zone_properties, SEOUL_SRID, encoding)


def read_national_zones(root: Path, encoding: str = "cp949") -> list[Zone]:
    """root 아래 연속주제도 SHP(시·도별 압축을 푼 폴더). 서울·옛 시·도 코드 파일·땅 쓰임 조각은 뺀다.

    좌표계는 EPSG:5186 판만 쓴다. 같은 폴더의 `_5174_` 판은 파일 이름 형식이 달라 national_file이 거른다.
    """
    out: list[Zone] = []
    for shp in sorted(root.rglob("*.shp")):
        layer = national_file(shp.name)
        if layer is None:
            continue
        out += _read(
            shp,
            lambda rec, layer=layer: national_zone_properties(rec, layer),
            NATIONAL_SRID,
            encoding,
        )
    return out


async def export_redevelopment(
    session: AsyncSession,
    out_path: Path,
    *,
    shp_path: Path | None = None,
    national_dir: Path | None = None,
) -> int:
    """서울(shp_path)·서울 밖(national_dir) 중 받은 것만 out_path 하나에 쓴다."""
    zones = (read_zones(shp_path) if shp_path else []) + (
        read_national_zones(national_dir) if national_dir else []
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with out_path.open("w", encoding="utf-8") as f:
        for srid in (SEOUL_SRID, NATIONAL_SRID):
            same = [z for z in zones if z[2] == srid]
            for i in range(0, len(same), _BATCH):
                chunk = same[i : i + _BATCH]
                params = {"gs": [json.dumps(g) for _, g, _ in chunk], "srid": srid}
                rows = (await session.execute(_TRANSFORM, params)).all()
                for (props, _, _), (geom, area) in zip(chunk, rows, strict=True):
                    if not geom:
                        continue
                    if not props["area_m2"]:
                        if (area or 0) < NATIONAL_MIN_AREA_M2:
                            continue
                        props = {**props, "area_m2": int(area)}
                    feature = {"type": "Feature", "geometry": json.loads(geom), "properties": props}
                    f.write(json.dumps(feature, ensure_ascii=False) + "\n")
                    n += 1
    return n
