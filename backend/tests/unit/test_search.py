"""검색어 정리·순위 규칙 테스트."""

import pytest

from app.domain.search import like_pattern, normalize_query, rank


def test_spaces_are_ignored() -> None:
    assert normalize_query(" 도안  우미린 ") == "도안우미린"


@pytest.mark.parametrize(
    ("raw", "pattern"), [("%", r"%\%%"), ("a_b", r"%a\_b%"), ("a\\b", r"%a\\b%")]
)
def test_wildcards_from_user_are_escaped(raw: str, pattern: str) -> None:
    assert like_pattern(raw) == pattern


def test_rank_exact_prefix_contains() -> None:
    assert rank("봉명동", "봉명동") == 0
    assert rank("도안우미린트리쉐이드", "도안우미") == 1
    assert rank("신도안우미린", "우미린") == 2


def test_region_matches_without_admin_suffix() -> None:
    assert rank("유성구", "유성", is_region=True) == 0  # 사람들은 "유성"으로 유성구를 찾는다
    assert rank("유성구", "유성") == 1  # 단지 이름에는 적용하지 않는다
    assert rank("서울특별시", "서울", is_region=True) == 0
