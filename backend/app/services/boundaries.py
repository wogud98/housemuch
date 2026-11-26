"""전국 행정구역 경계 내보내기 (use case).

브이월드에서 시·도, 시·군·구, 읍·면·동 경계를 받아 GeoJSON 줄 단위 파일(한 줄 = 도형 1개)로 쓴다.
이 파일을 tippecanoe가 지도 타일(PMTiles)로 만든다(scripts/build-tiles.sh).
"""

import json
import logging
from collections import Counter
from pathlib import Path

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.overpass import fetch_rail_routes
from app.clients.vworld import LAYERS, VworldClient
from app.domain.boundaries import to_tile_feature
from app.domain.housing import RegionLevel
from app.domain.regions import dong_label
from app.domain.subway import relations_to_features
from app.repositories import regions as region_repo

logger = logging.getLogger(__name__)

# 시·도 코드의 첫 자리(1–5). 한 번에 전국을 요청하지 않고 나눠 받는다(응답 크기·시간 제한 대비).
_FIRST_DIGITS = ("1", "2", "3", "4", "5")


async def export_boundaries(client: VworldClient, out: Path) -> Counter[RegionLevel]:
    """경계를 out 파일에 쓰고 단계별 도형 수를 돌려준다. 같은 코드가 두 번 오면 처음 것만 쓴다."""
    out.parent.mkdir(parents=True, exist_ok=True)
    counts: Counter[RegionLevel] = Counter()
    seen: set[str] = set()
    tmp = out.with_suffix(
        out.suffix + ".tmp"
    )  # 다 쓴 뒤에만 바꿔 끼워, 중간에 실패해도 이전 파일이 남게 한다
    with tmp.open("w", encoding="utf-8") as f:
        for level, layer in LAYERS.items():
            for digit in _FIRST_DIGITS:
                async for feature in client.iter_features(layer, digit):
                    tile = to_tile_feature(
                        feature,
                        level=level,
                        code_field=layer.code_field,
                        name_field=layer.name_field,
                    )
                    code = tile["properties"]["code"]
                    if code in seen:
                        continue
                    seen.add(code)
                    f.write(json.dumps(tile, ensure_ascii=False, separators=(",", ":")) + "\n")
                    counts[level] += 1
            logger.info("경계 %s: %d개", level.value, counts[level])
    tmp.replace(out)
    return counts


async def load_boundaries(session: AsyncSession, path: Path) -> Counter[RegionLevel]:
    """export_boundaries가 쓴 파일을 읽어 regions.geom에 넣는다(검색 결과 이동 범위, 공간 질의용)."""
    rows: list[tuple[str, RegionLevel, str, str]] = []
    with path.open(encoding="utf-8") as f:
        for line in f:
            feature = json.loads(line)
            props = feature["properties"]
            rows.append(
                (
                    props["code"],
                    RegionLevel(props["level"]),
                    props["name"],
                    json.dumps(feature["geometry"]),
                )
            )
    await region_repo.upsert_region_geoms(session, rows)
    await session.commit()
    counts: Counter[RegionLevel] = Counter(level for _, level, _, _ in rows)
    logger.info("경계 DB 저장: %s", {lv.value: n for lv, n in counts.items()})
    return counts


async def export_subway(http: httpx.AsyncClient, out: Path) -> int:
    """지하철·광역철도 노선(노선 색 포함)을 GeoJSON 줄 파일로 쓴다. tippecanoe가 subway.pmtiles로 만든다."""
    relations = await fetch_rail_routes(http)
    features = relations_to_features(relations)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(out.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        for feature in features:
            f.write(json.dumps(feature, ensure_ascii=False, separators=(",", ":")) + "\n")
    tmp.replace(out)
    lines = {ft["properties"]["line"] for ft in features}
    logger.info("지하철 노선 %d개, 선분 %d개 저장", len(lines), len(features))
    return len(lines)


async def export_region_labels(session: AsyncSession, out: Path) -> int:
    """지역 이름 지점(지역마다 1개)을 GeoJSON 줄 파일로 쓴다. tippecanoe가 region-labels.pmtiles로 만든다.

    행정구역 타일의 도형에 이름을 붙이면 타일 조각마다 이름이 반복돼서(사용자 의견 2026-11-26) 점 하나로 따로 만든다.
    표기: 시·도는 이름 그대로(전북특별자치도), 시·군·구도 이름, 동은 "○○구 ○○동"(domain.regions.dong_label).
    """
    out.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with out.open("w", encoding="utf-8") as f:
        for level in (RegionLevel.SIDO, RegionLevel.SIGUNGU, RegionLevel.DONG):
            for code, name, full_name, point in await region_repo.label_points(session, level):
                label = dong_label(full_name) if level is RegionLevel.DONG else name
                feature = {
                    "type": "Feature",
                    "geometry": json.loads(point),
                    "properties": {"code": code, "level": level.value, "label": label},
                }
                f.write(json.dumps(feature, ensure_ascii=False) + "\n")
                n += 1
    return n
