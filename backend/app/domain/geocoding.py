"""주소 → 좌표 변환 규칙 (순수 함수): 단지 지번, 생활 시설(마트) 주소 정리."""

import re

# 좌표가 단지의 동 경계에서 이만큼(미터) 벗어나도 받아들인다. 경계선 근처 단지, 지번 대표점 오차를 흡수한다.
OUTSIDE_TOLERANCE_M = 200


def parcel_address(region_full_name: str, jibun: str) -> str | None:
    """'대전광역시 유성구 용계동' + '701' → '대전광역시 유성구 용계동 701'.

    지번이 없거나 일부가 가려진 경우(단독·다가구의 "6**" 등)는 좌표를 구할 수 없어 None.
    """
    jibun = jibun.strip()
    if not jibun or "*" in jibun or not region_full_name.strip():
        return None
    return f"{region_full_name.strip()} {jibun}"


# 도로명: "…은평터널로 27", "…수성로 175", "…길 12-3"
_ROAD = re.compile(r"^(.*?[가-힣0-9](?:로|길)\s*\d+(?:-\d+)?)(?!\d)")
# 지번: "…동촌리 113-4", "…청라동 6-16", "…산곡동 산 12"
_PARCEL = re.compile(r"^(.*?[가-힣0-9](?:동|리|가)\s+(?:산\s*)?\d+(?:-\d+)?)(?!\d)")


def facility_address(raw: str | None) -> tuple[str, str] | None:
    """시설 주소 → (브이월드 주소 종류 "road"|"parcel", 정리한 주소). 번지까지 찾을 수 없으면 None.

    원자료(대규모점포)는 "…동촌리 113-4 일원(…지구단위계획구역 B1블럭)", "…아차산로 402, 판매시설 지하1층 (자양동)",
    "…청라동 6-16 등 2필지"처럼 번지 뒤에 설명이 붙어 있어, 괄호·쉼표 뒤를 버리고 번지까지만 남긴다.
    """
    if not raw:
        return None
    text = re.split(r"[(,]", raw, maxsplit=1)[0].strip()
    if m := _ROAD.match(text):
        return "road", m.group(1)
    if m := _PARCEL.match(text):
        return "parcel", m.group(1)
    return None
