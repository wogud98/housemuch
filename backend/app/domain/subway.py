"""지하철 노선(OpenStreetMap route relation) → 지도 타일용 GeoJSON 변환 규칙.

배경 지도 데이터에는 철도가 "철도/지하철"로만 분류돼 있고 몇 호선인지·노선 색이 없다(2026-11-19 확인).
그래서 OpenStreetMap의 노선 정보(relation: route=subway 등)를 따로 받아 노선 색(colour 태그)을 붙여 그린다.

같은 노선이 방향별로 두 번 들어 있다("서울 지하철 3호선: 대화 → 오금", "...: 오금 → 대화").
이름에서 방향 부분을 떼어 한 노선으로 보고, 같은 선로(way)는 한 번만 그린다.
"""

import re
from typing import Any

# 노선 색이 없는 경우의 기본 색(중간 회색). 실제 데이터에서 205개 중 7개가 색이 없었다.
DEFAULT_COLOUR = "#8a8f98"

_DIRECTION = re.compile(r"\s*[:：].*$")  # ": 대화 → 오금" 같은 방향 표시
_PAREN_DIRECTION = re.compile(r"\s*\((?:[^)]*방향|[^)]*행)\)\s*$")  # "(대저방향)" 같은 표시
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def line_name(tags: dict[str, str]) -> str:
    """'서울 지하철 2호선: 외선순환' → '서울 지하철 2호선', '부산 도시철도 3호선 (대저방향)' → '부산 도시철도 3호선'."""
    name = (tags.get("name:ko") or tags.get("name") or tags.get("ref") or "").strip()
    name = _DIRECTION.sub("", name)
    return _PAREN_DIRECTION.sub("", name).strip()


def line_colour(tags: dict[str, str]) -> str:
    colour = (tags.get("colour") or "").strip()
    return colour.upper() if _HEX.match(colour) else DEFAULT_COLOUR


def relations_to_features(relations: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Overpass `out geom` 응답의 relation 목록 → 노선 선분 GeoJSON 목록(노선·선로가 같으면 한 번만)."""
    seen: set[tuple[str, int]] = set()
    features: list[dict[str, Any]] = []
    for rel in relations:
        tags = rel.get("tags") or {}
        name = line_name(tags)
        if not name:
            continue
        colour = line_colour(tags)
        for member in rel.get("members") or []:
            if member.get("type") != "way" or member.get("role") not in ("", None):
                continue  # 역·승강장(role: stop/platform)은 빼고 선로만
            geometry = member.get("geometry") or []
            key = (name, int(member.get("ref", 0)))
            if len(geometry) < 2 or key in seen:
                continue
            seen.add(key)
            features.append(
                {
                    "type": "Feature",
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [[p["lon"], p["lat"]] for p in geometry],
                    },
                    "properties": {
                        "line": name,
                        "colour": colour,
                        "network": tags.get("network", ""),
                    },
                    "tippecanoe": {"layer": "subway", "minzoom": 8},
                }
            )
    return features
