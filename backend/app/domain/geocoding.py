"""단지 지번 → 좌표 변환 규칙 (순수 함수)."""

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
