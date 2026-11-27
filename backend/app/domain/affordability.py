"""'살 수 있는 곳' 비율 세기(순수 함수): 동별 정렬된 거래 가격 + 구분별 최대 집값 → 지역별 (거래 수, 이하 거래 수).

구분(규제지역·수도권·지방)은 동 코드 앞자리로 판정한다(loan_calc.classify_area와 같은 규칙, 규칙 앞자리는 최대 8자리라
동 단위로 판정해도 거래마다 판정한 것과 같다). 동마다 이분 탐색으로 세고, 시·도·시·군·구는 동 값을 더한다.
"""

from bisect import bisect_right
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from app.domain.housing import RegionLevel, prefix_length


def area_class(dong: str, regulated: Sequence[str], capital: Sequence[str]) -> str:
    if any(dong.startswith(p) for p in regulated):
        return "regulated"
    if any(dong.startswith(p) for p in capital):
        return "capital"
    return "local"


@dataclass(frozen=True)
class Capped:
    """면적 상한이 있는 대출(디딤돌 85㎡ 등)로 더 살 수 있는 거래: 그 면적 이하 거래 가격(동별 오름차순)과 구분별 최대 집값."""

    prices_by_dong: Mapping[str, Sequence[int]]
    max_price: Mapping[str, int]


def count_affordable(
    prices_by_dong: Mapping[str, Sequence[int]],
    level: RegionLevel,
    regulated: Sequence[str],
    capital: Sequence[str],
    max_price: Mapping[str, int],
    capped: Capped | None = None,
) -> list[tuple[str, int, int]]:
    """(지역 코드 10자리, 거래 수, 살 수 있는 거래 수). 가격 목록은 오름차순이어야 한다.

    살 수 있는 거래 = 최대 집값(max_price) 이하 거래 + 면적 상한 이하이면서 그 상품의 최대 집값(capped) 이하인 거래.
    두 조건을 겹치지 않게 센다(작은 거래 중 max_price 이하는 앞에서 이미 셌다).
    """
    keep = prefix_length(level)
    totals: dict[str, list[int]] = {}
    for dong, prices in prices_by_dong.items():
        cls = area_class(dong, regulated, capital)
        limit = max_price[cls]
        code = dong[:keep].ljust(10, "0")
        t = totals.setdefault(code, [0, 0])
        t[0] += len(prices)
        t[1] += bisect_right(prices, limit)
        if capped is not None and capped.max_price[cls] > limit:
            small = capped.prices_by_dong.get(dong, [])
            t[1] += bisect_right(small, capped.max_price[cls]) - bisect_right(small, limit)
    return [(code, n, inside) for code, (n, inside) in sorted(totals.items())]
