"""지도 색 단계(분위수) 테스트."""

import pytest

from app.domain.color_scale import class_of, quantile_breaks


def test_breaks_split_values_into_equal_sized_groups() -> None:
    values = list(range(1, 71))  # 1..70, 7단계면 단계마다 10개쯤
    breaks = quantile_breaks(values)
    assert len(breaks) == 6
    assert breaks == sorted(breaks)
    counts = [0] * 7
    for v in values:
        counts[class_of(v, breaks)] += 1
    assert max(counts) - min(counts) <= 2


def test_extreme_values_do_not_squash_the_rest() -> None:
    # 아주 비싼 한 곳(강남 같은)이 있어도 나머지가 한 색으로 몰리지 않는다.
    values = [100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 10_000]
    breaks = quantile_breaks(values)
    assert len({class_of(v, breaks) for v in values[:-1]}) >= 5


def test_lowest_and_highest_get_first_and_last_class() -> None:
    values = list(range(100, 800, 10))
    breaks = quantile_breaks(values)
    assert class_of(min(values), breaks) == 0
    assert class_of(max(values), breaks) == len(breaks)


@pytest.mark.parametrize("values", [[], [5, 5, 5, 5, 5, 5, 5, 5], [1, 2, 3]])
def test_too_few_or_identical_values_give_single_color(values: list[float]) -> None:
    assert quantile_breaks(values) == []


def test_many_ties_merge_duplicate_breaks() -> None:
    breaks = quantile_breaks([1] * 50 + [2, 3, 4, 5, 6, 7, 8])
    assert breaks == sorted(set(breaks))
