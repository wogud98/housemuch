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
