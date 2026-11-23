"""서울 정비구역 SHP → GeoJSON 줄 파일(지도 타일 재료). scripts/build-tiles.sh가 PMTiles로 만든다.

- SHP 읽기: pyshp(순수 파이썬). 좌표계는 EPSG:5174(Korean 1985 / Modified Central Belt, .prj로 확인).
- 좌표 변환: PostGIS ST_Transform(5174 → 4326). 마트 좌표(5174)에서 OSM과 중앙값 32m로 검증한 같은 변환.
  DB에는 아무것도 저장하지 않는다(변환 계산에만 쓴다).
"""

import json
from pathlib import Path
from typing import Any

import shapefile
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.redevelopment import zone_properties

_BATCH = 200
_TRANSFORM = text(
    "SELECT ST_AsGeoJSON(ST_Transform(ST_SetSRID(ST_MakeValid(ST_GeomFromGeoJSON(g)), 5174), 4326), 6) "
    "FROM unnest(CAST(:gs AS text[])) WITH ORDINALITY AS t(g, i) ORDER BY i"
)


def read_zones(
    shp_path: Path, encoding: str = "cp949"
) -> list[tuple[dict[str, Any], dict[str, Any]]]:
    """(지도 속성, 5174 GeoJSON 도형) 목록. 넣지 않을 구역(역세권 사업·준공 등)은 뺀다."""
    reader = shapefile.Reader(str(shp_path), encoding=encoding)
    names = [f[0] for f in reader.fields[1:]]
    out: list[tuple[dict[str, Any], dict[str, Any]]] = []
    for sr in reader.iterShapeRecords():
        props = zone_properties(dict(zip(names, sr.record, strict=True)))
        if props is None or not sr.shape.points:
            continue
        out.append((props, dict(sr.shape.__geo_interface__)))
    return out


async def export_redevelopment(session: AsyncSession, shp_path: Path, out_path: Path) -> int:
    zones = read_zones(shp_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with out_path.open("w", encoding="utf-8") as f:
        for i in range(0, len(zones), _BATCH):
            chunk = zones[i : i + _BATCH]
            rows = (
                (await session.execute(_TRANSFORM, {"gs": [json.dumps(g) for _, g in chunk]}))
                .scalars()
                .all()
            )
            for (props, _), geom in zip(chunk, rows, strict=True):
                if not geom:
                    continue
                feature = {"type": "Feature", "geometry": json.loads(geom), "properties": props}
                f.write(json.dumps(feature, ensure_ascii=False) + "\n")
                n += 1
    return n
