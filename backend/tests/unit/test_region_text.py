"""상담 지역 글 나누기(domain/region_text.py)."""

import pytest

from app.domain.region_text import region_grounded, split_regions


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


@pytest.mark.parametrize(
    ("region", "text", "ok"),
    [
        ("구리시", "구리에 집 사고 싶어", True),  # LLM이 붙인 '시'는 무시
        ("경기도 구리시", "경기도 구리시, 생애최초", True),
        ("서울특별시 노원구", "서울 노원구 2억", True),
        ("구리, 남양주", "구리랑 남양주 둘 다", True),
        ("노왼그", "노원구 2억 연봉 9천", False),  # 가벼운 모델이 글자를 틀리게 낸 실제 사례
        ("경긵도 구리시", "경기도 구리시, 생애최초", False),
    ],
)
def test_region_grounded(region: str, text: str, ok: bool) -> None:
    assert region_grounded(region, text) is ok
