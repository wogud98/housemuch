"""주택 유형과 행정구역 코드 규칙.

법정동 코드는 10자리 숫자다: 시·도(2) + 시·군·구(3) + 읍·면·동(3) + 리(2).
예) 대전광역시 유성구 봉명동 = 30 200 116 00 → "3020011600"
상위 지역 코드는 아랫자리를 0으로 채워 만든다. 시·군·구 = "3020000000", 시·도 = "3000000000".
"""

from enum import StrEnum


class HousingType(StrEnum):
    """공공데이터포털이 API를 따로 제공하는 주택 유형 4가지 (spec F6)."""

    APARTMENT = "apartment"  # 아파트
    OFFICETEL = "officetel"  # 오피스텔
    ROW_HOUSE = "row_house"  # 연립·다세대
    DETACHED = "detached"  # 단독·다가구


class RegionLevel(StrEnum):
    SIDO = "sido"  # 시·도
    SIGUNGU = "sigungu"  # 시·군·구
    DONG = "dong"  # 법정동(읍·면·동)


REGION_CODE_LENGTH = 10

# 각 단계에서 의미 있는 앞자리 수
_PREFIX_LENGTH = {RegionLevel.SIDO: 2, RegionLevel.SIGUNGU: 5, RegionLevel.DONG: 8}


def validate_region_code(code: str) -> str:
    if len(code) != REGION_CODE_LENGTH or not code.isdigit():
        raise ValueError(f"법정동 코드는 숫자 10자리여야 합니다: {code!r}")
    return code


def region_code_at(code: str, level: RegionLevel) -> str:
    """법정동 코드를 원하는 단계의 지역 코드로 바꾼다.

    >>> region_code_at("3020011600", RegionLevel.SIGUNGU)
    '3020000000'
    """
    validate_region_code(code)
    n = _PREFIX_LENGTH[level]
    return code[:n].ljust(REGION_CODE_LENGTH, "0")
