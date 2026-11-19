"""행정구역 경계를 지도 타일용 GeoJSON으로 바꾸는 규칙 (ADR-0003).

- 코드: 브이월드는 단계마다 길이가 다르다(시·도 2, 시·군·구 5, 읍·면·동 8자리).
  우리 시세(/stats)는 10자리 법정동 코드를 쓰므로 뒤를 0으로 채워 맞춘다.
- 확대 단계(zoom): 한 타일 파일에 세 단계를 함께 넣고, 단계마다 보이는 확대 범위를 정한다.
  tippecanoe는 도형마다 붙은 "tippecanoe" 속성을 읽어 그 범위의 타일에만 도형을 넣는다.
  화면(frontend)의 단계 전환 기준도 이 값과 맞춰야 한다(frontend/src/lib/levels.ts).
"""

from typing import Any

from app.domain.housing import REGION_CODE_LENGTH, RegionLevel

# 단계별 타일 확대 범위. 겹치는 구간을 1단계 두어 전환할 때 빈 화면이 생기지 않게 한다.
ZOOM_RANGE: dict[RegionLevel, tuple[int, int]] = {
    RegionLevel.SIDO: (0, 7),
    RegionLevel.SIGUNGU: (6, 10),
    RegionLevel.DONG: (9, 13),
}


def to_region_code(raw: str) -> str:
    """'30200115'(8자리) → '3020011500'. 숫자가 아니거나 너무 길면 ValueError."""
    code = raw.strip()
    if not code.isdigit() or len(code) > REGION_CODE_LENGTH:
        raise ValueError(f"행정구역 코드 형식이 아닙니다: {raw!r}")
    return code.ljust(REGION_CODE_LENGTH, "0")


def to_tile_feature(
    feature: dict[str, Any], *, level: RegionLevel, code_field: str, name_field: str
) -> dict[str, Any]:
    """브이월드 도형 1개 → 타일용 GeoJSON 도형 1개(필요한 속성만 남긴다)."""
    props = feature.get("properties") or {}
    minzoom, maxzoom = ZOOM_RANGE[level]
    return {
        "type": "Feature",
        "geometry": feature["geometry"],
        "properties": {
            "code": to_region_code(str(props.get(code_field, ""))),
            "name": str(props.get(name_field) or "").strip(),
            "level": level.value,
        },
        "tippecanoe": {"layer": "regions", "minzoom": minzoom, "maxzoom": maxzoom},
    }
