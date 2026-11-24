"""주택 유형과 행정구역 코드 규칙.

법정동 코드는 10자리 숫자다: 시·도(2) + 시·군·구(3) + 읍·면·동(3) + 리(2).
예) 대전광역시 유성구 봉명동 = 30 200 111 00 → "3020011100"
    충청북도 옥천군 옥천읍 서정리 = 43 730 250 ?? (리 코드가 끝 2자리)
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
    DONG = "dong"  # 읍·면·동 (지도의 가장 작은 단위)
    RI = "ri"  # 리. 거래를 정확한 위치에 저장하려고 둔다. 집계는 읍·면으로 합친다


# 지도와 시세 집계에 쓰는 단계. 리는 너무 작아서 집계하지 않는다.
STAT_LEVELS = (RegionLevel.SIDO, RegionLevel.SIGUNGU, RegionLevel.DONG)

REGION_CODE_LENGTH = 10

# 각 단계에서 의미 있는 앞자리 수
_PREFIX_LENGTH = {
    RegionLevel.SIDO: 2,
    RegionLevel.SIGUNGU: 5,
    RegionLevel.DONG: 8,
    RegionLevel.RI: 10,
}


def validate_region_code(code: str) -> str:
    if len(code) != REGION_CODE_LENGTH or not code.isdigit():
        raise ValueError(f"법정동 코드는 숫자 10자리여야 합니다: {code!r}")
    return code


def prefix_length(level: RegionLevel) -> int:
    """이 단계의 지역 코드에서 의미 있는 앞자리 수(시·도 2, 시·군·구 5, 읍·면·동 8)."""
    return _PREFIX_LENGTH[level]


def region_code_at(code: str, level: RegionLevel) -> str:
    """법정동 코드를 원하는 단계의 지역 코드로 바꾼다.

    >>> region_code_at("3020011100", RegionLevel.SIGUNGU)
    '3020000000'
    """
    validate_region_code(code)
    n = _PREFIX_LENGTH[level]
    return code[:n].ljust(REGION_CODE_LENGTH, "0")


def level_of(code: str) -> RegionLevel:
    """코드 모양으로 단계를 알아낸다. 아랫자리가 모두 0이면 그 위 단계다."""
    validate_region_code(code)
    if code[2:] == "00000000":
        return RegionLevel.SIDO
    if code[5:] == "00000":
        return RegionLevel.SIGUNGU
    if code[8:] == "00":
        return RegionLevel.DONG
    return RegionLevel.RI


def code_prefix(code: str) -> str:
    """지역 코드에서 의미 있는 앞자리만 남긴다. 하위 지역을 모두 찾을 때(startswith) 쓴다.

    >>> code_prefix("3020000000")  # 유성구 → 유성구 아래 모든 동
    '30200'
    """
    return code[: _PREFIX_LENGTH[level_of(code)]]


def code_range(prefix: str) -> tuple[str, str]:
    """앞자리 prefix로 시작하는 모든 10자리 코드의 [최소, 최대] 범위.

    DB에서 "앞자리로 찾기"를 LIKE 'prefix%' 대신 BETWEEN lo AND hi로 쓰려고 둔다.
    PostgreSQL 기본 정렬 규칙(C가 아닌 로케일)에서는 LIKE 앞자리 검색이 인덱스를 못 써서 표 전체를 읽는다.
    실측: 봉명동 최근 거래 65ms(LIKE, 전체 읽기) → 2.5ms(BETWEEN, 인덱스).

    >>> code_range("30200")
    ('3020000000', '3020099999')
    """
    if not prefix.isdigit() or len(prefix) > REGION_CODE_LENGTH:
        raise ValueError(f"코드 앞자리 형식이 아닙니다: {prefix!r}")
    return prefix.ljust(REGION_CODE_LENGTH, "0"), prefix.ljust(REGION_CODE_LENGTH, "9")
