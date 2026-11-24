"""상담 지역 글 나누기(domain/region_text.py)."""

import pytest

from app.domain.region_text import split_regions


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("경기도 구리, 남양주시", ["경기도 구리", "경기도 남양주시"]),
        ("구리, 남양주시 쪽", ["구리", "남양주시"]),
        ("서울 용산구와 마포구", ["서울 용산구", "서울 마포구"]),
        ("용산구 근처", ["용산구"]),
        ("대전 유성구 봉명동", ["대전 유성구 봉명동"]),
        ("성남시·하남시/광명시 또는 과천시", ["성남시", "하남시", "광명시"]),  # 최대 3곳
        ("구리, 구리", ["구리"]),
        ("과천시", ["과천시"]),  # 이름 속 '과'는 나누지 않음
        ("서울 구로", ["서울 구로"]),  # 이름이 '로'로 끝나면 자르지 않음
        ("종로랑 을지로 쪽", ["종로", "을지로"]),
        ("강남으로", ["강남"]),
        ("남양주시로", ["남양주시"]),
    ],
)
def test_split_regions(text: str, expected: list[str]) -> None:
    assert split_regions(text) == expected
