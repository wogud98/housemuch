"""상담 지역 글 나누기: 시·도 이름이 띄어 쓰여 이어질 때와 "○○권"(사용자 제보 2026-11-28).

"서울 경기권에서 살 수 있는 집? 대출은 얼마까지 가능해"에 "'서울 경기권' 지역을 찾지 못했습니다"라고 답했다.
시·도 아래에 다른 시·도는 없으니 띄어 쓴 시·도 이름마다 다른 지역이고, "권"은 지역을 흐리는 말이다."""

import pytest

from app.domain.region_text import CAPITAL_AREA, split_regions


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("서울 경기권", ["서울", "경기"]),  # 제보된 질문
        ("서울 경기", ["서울", "경기"]),
        ("경기권 서울", ["경기", "서울"]),
        ("서울특별시 경기도", ["서울특별시", "경기도"]),
        ("인천 경기 쪽", ["인천", "경기"]),
        ("서울 노원구 경기 구리시", ["서울 노원구", "경기 구리시"]),
        ("강남권", ["강남"]),
        ("수도권", list(CAPITAL_AREA)),
        ("수도권 쪽", list(CAPITAL_AREA)),
        ("경기도 구리, 서울", ["경기도 구리", "서울"]),  # 뒤가 시·도면 앞 상위 이름을 붙이지 않는다
    ],
)
def test_provinces_are_separate_regions(text: str, expected: list[str]) -> None:
    assert split_regions(text) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        # 경기도 광주시: "광주"는 광주광역시와 겹쳐 시·도로 나누지 않는다
        ("경기 광주", ["경기 광주"]),
        ("경기도 광주시", ["경기도 광주시"]),
        ("광주광역시 북구", ["광주광역시 북구"]),
        ("수원시 권선구", ["수원시 권선구"]),  # "권"으로 시작하는 이름은 그대로
        ("대전 유성구 봉명동", ["대전 유성구 봉명동"]),
    ],
)
def test_names_inside_one_province_stay_together(text: str, expected: list[str]) -> None:
    assert split_regions(text) == expected
