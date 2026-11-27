"""'살 수 있는 곳' 비율 세기(domain/affordability.py)."""

from app.domain.affordability import area_class, count_affordable
from app.domain.housing import RegionLevel

PRICES = {
    "11170101": [3, 5, 7, 9, 11],  # 용산구(규제지역 앞자리 11170)
    "11170102": [4, 4],
    "41360250": [4],  # 남양주(수도권)
    "30200111": [1, 2, 3],  # 대전(지방)
}
LIMITS = {"regulated": 6, "capital": 3, "local": 2}


def test_area_class_uses_prefixes() -> None:
    assert area_class("11170101", ["11170"], ["11", "41"]) == "regulated"
    assert area_class("41360250", ["11170"], ["11", "41"]) == "capital"
    assert area_class("30200111", ["11170"], ["11", "41"]) == "local"


def test_counts_per_level_with_class_limits() -> None:
    sgg = count_affordable(PRICES, RegionLevel.SIGUNGU, ["11170"], ["11", "41"], LIMITS)
    assert sgg == [("1117000000", 7, 4), ("3020000000", 3, 2), ("4136000000", 1, 0)]
    sido = dict(
        (c, (n, i))
        for c, n, i in count_affordable(PRICES, RegionLevel.SIDO, ["11170"], ["11", "41"], LIMITS)
    )
    assert sido["1100000000"] == (7, 4)
    dong = dict(
        (c, (n, i))
        for c, n, i in count_affordable(PRICES, RegionLevel.DONG, ["11170"], ["11", "41"], LIMITS)
    )
    assert dong["1117010100"] == (5, 2) and dong["1117010200"] == (2, 2)
    # 최대 집값과 같은 가격은 '이하'에 든다
    assert count_affordable({"30200111": [2]}, RegionLevel.DONG, [], [], LIMITS) == [
        ("3020011100", 1, 1)
    ]


def test_capped_loan_counts_only_small_trades_without_double_counting() -> None:
    # 디딤돌처럼 면적 상한(85㎡)이 있는 대출: 그 크기 이하 거래만 그 대출의 최대 집값까지 더 센다
    from app.domain.affordability import Capped

    prices = {"30200111": [1, 2, 3, 4, 5]}  # 대전(지방) 전체
    small = {"30200111": [1, 3, 4]}  # 그중 85㎡ 이하
    capped = Capped(prices_by_dong=small, max_price={"regulated": 0, "capital": 0, "local": 4})
    rows = count_affordable(prices, RegionLevel.DONG, [], [], LIMITS, capped)
    # 2 이하 전체(1·2) + 작은 거래 중 2 초과 4 이하(3·4) = 4. 작은 1은 두 번 세지 않음, 큰 5는 안 됨
    assert rows == [("3020011100", 5, 4)]
    # 면적 상한 대출의 최대 집값이 더 작으면 더할 것이 없다
    lower = Capped(prices_by_dong=small, max_price={"regulated": 0, "capital": 0, "local": 1})
    assert count_affordable(prices, RegionLevel.DONG, [], [], LIMITS, lower) == [
        ("3020011100", 5, 2)
    ]
