"""시세 집계 규칙 테스트 (spec 5절)."""

from datetime import date
from decimal import Decimal

import pytest

from app.domain.housing import HousingType, RegionLevel
from app.domain.price_stats import (
    HIGH_DISPERSION_CV,
    MIN_TRADES,
    RegionStat,
    TradeForStats,
    parse_base_ym,
    summarize,
    summarize_all_levels,
)

BONGMYEONG = "3020011100"  # 대전 유성구 봉명동
APT = HousingType.APARTMENT


def trade(
    price_manwon: int,
    *,
    area: str = "100",
    on: date = date(2026, 10, 15),
    canceled: bool = False,
    region: str = BONGMYEONG,
) -> TradeForStats:
    return TradeForStats(region, APT, on, price_manwon * 10_000, Decimal(area), canceled)


def run(trades: list[TradeForStats], base_ym: str = "202610") -> RegionStat:
    return summarize(
        trades, region_code=BONGMYEONG, level=RegionLevel.DONG, housing_type=APT, base_ym=base_ym
    )


def test_median_per_m2_is_used_not_mean() -> None:
    # 100㎡ 기준 ㎡당 300·400·500·600·5000만 원. 평균은 크게 끌려가지만 중위값은 500만 원이다.
    stat = run([trade(p) for p in (30_000, 40_000, 50_000, 60_000, 500_000)])
    assert stat.median_per_m2 == 5_000_000
    assert stat.n == 5
    assert stat.period_months == 3


def test_canceled_trades_are_excluded() -> None:
    trades = [trade(50_000) for _ in range(MIN_TRADES)] + [trade(999_999, canceled=True)]
    stat = run(trades)
    assert stat.n == MIN_TRADES
    assert stat.max_price_krw == 50_000 * 10_000


def test_exactly_min_trades_is_sufficient() -> None:
    stat = run([trade(50_000) for _ in range(MIN_TRADES)])
    assert stat.is_sufficient


def test_period_expands_to_6_months_when_3_months_is_not_enough() -> None:
    recent = [trade(50_000, on=date(2026, 10, 1))]  # 최근 3개월 안: 1건
    older = [trade(40_000, on=date(2026, 6, 1)) for _ in range(MIN_TRADES - 1)]  # 5개월 전
    stat = run(recent + older)
    assert stat.period_months == 6
    assert stat.n == MIN_TRADES


def test_period_expands_to_12_months() -> None:
    old = [trade(40_000, on=date(2025, 12, 1)) for _ in range(MIN_TRADES)]  # 11개월 전
    stat = run(old)
    assert stat.period_months == 12
    assert stat.is_sufficient


def test_insufficient_data_has_no_representative_value() -> None:
    stat = run([trade(50_000) for _ in range(MIN_TRADES - 1)])
    assert not stat.is_sufficient
    assert stat.median_per_m2 is None
    assert stat.period_months == 12
    assert stat.n == MIN_TRADES - 1


def test_trades_after_base_month_are_ignored() -> None:
    future = [trade(50_000, on=date(2026, 11, 1)) for _ in range(MIN_TRADES)]
    assert not run(future, base_ym="202610").is_sufficient


def test_window_boundary_includes_first_month() -> None:
    # 기준 월 202610, 3개월 기간 = 8·9·10월. 8월 1일 거래는 포함, 7월 31일 거래는 제외.
    inside = [trade(50_000, on=date(2026, 8, 1)) for _ in range(MIN_TRADES)]
    assert run(inside).period_months == 3
    outside = [trade(50_000, on=date(2026, 7, 31)) for _ in range(MIN_TRADES)]
    assert run(outside).period_months == 6


def test_high_dispersion_is_flagged() -> None:
    spread = run([trade(p) for p in (10_000, 20_000, 50_000, 90_000, 150_000)])
    assert spread.cv is not None and spread.cv >= HIGH_DISPERSION_CV
    assert spread.is_high_dispersion
    even = run([trade(p) for p in (49_000, 50_000, 50_000, 51_000, 50_500)])
    assert not even.is_high_dispersion


def test_price_per_m2_uses_area() -> None:
    # 같은 5억 원이어도 50㎡는 ㎡당 1000만 원, 100㎡는 500만 원이다.
    small = run([trade(50_000, area="50") for _ in range(MIN_TRADES)])
    assert small.median_per_m2 == 10_000_000


def test_summarize_all_levels_rolls_up_to_sigungu_and_sido() -> None:
    jukdong = "3020012100"  # 같은 유성구의 죽동
    trades = [trade(50_000) for _ in range(3)] + [trade(50_000, region=jukdong) for _ in range(3)]
    stats = {(s.region_code, s.level): s for s in summarize_all_levels(trades, base_ym="202610")}

    assert stats[("3020011100", RegionLevel.DONG)].n == 3  # 동 단위는 부족
    assert not stats[("3020011100", RegionLevel.DONG)].is_sufficient
    assert stats[("3020000000", RegionLevel.SIGUNGU)].n == 6  # 구 단위로 합치면 충분
    assert stats[("3020000000", RegionLevel.SIGUNGU)].is_sufficient
    assert stats[("3000000000", RegionLevel.SIDO)].n == 6


@pytest.mark.parametrize("bad", ["2026-10", "202613", "20261", "abcdef"])
def test_invalid_base_ym_is_rejected(bad: str) -> None:
    with pytest.raises(ValueError):
        parse_base_ym(bad)


def detached(price_manwon: int) -> TradeForStats:
    # 단독·다가구는 전용면적이 없다.
    return TradeForStats(
        BONGMYEONG, HousingType.DETACHED, date(2026, 10, 15), price_manwon * 10_000, None, False
    )


def test_detached_uses_median_sale_price_not_per_m2() -> None:
    stat = summarize(
        [detached(p) for p in (50_000, 60_000, 70_000, 80_000, 900_000)],
        region_code=BONGMYEONG,
        level=RegionLevel.DONG,
        housing_type=HousingType.DETACHED,
        base_ym="202610",
    )
    assert stat.median_per_m2 is None
    assert stat.median_price_krw == 70_000 * 10_000
    assert stat.is_sufficient
    assert stat.cv is not None  # 거래가 기준으로 잰다


def test_apartment_also_keeps_median_sale_price() -> None:
    stat = run([trade(p) for p in (30_000, 40_000, 50_000, 60_000, 70_000)])
    assert stat.median_price_krw == 50_000 * 10_000
    assert stat.median_per_m2 == 5_000_000


def test_ri_trades_roll_up_to_eup_myeon() -> None:
    ri = "4373025021"  # 옥천군 옥천읍 죽향리
    trades = [trade(50_000, region=ri) for _ in range(MIN_TRADES)]
    codes = {(s.region_code, s.level) for s in summarize_all_levels(trades, base_ym="202610")}
    assert ("4373025000", RegionLevel.DONG) in codes  # 리 → 읍으로 합쳐짐
    assert all(level is not RegionLevel.RI for _, level in codes)


def test_recent_months_crosses_year_boundary() -> None:
    from app.services.backfill import recent_months

    assert recent_months("202611", 6) == [
        "202606",
        "202607",
        "202608",
        "202609",
        "202610",
        "202611",
    ]
    assert recent_months("202602", 3) == ["202512", "202601", "202602"]


def test_default_base_month_skips_current_incomplete_month() -> None:
    from app.domain.price_stats import default_base_ym

    months = ["202609", "202610", "202611"]
    assert default_base_ym(months, date(2026, 11, 19)) == "202610"  # 11월은 아직 신고 중
    assert default_base_ym(months, date(2026, 12, 1)) == "202611"  # 12월이 되면 11월
    assert default_base_ym(["202611"], date(2026, 11, 19)) == "202611"  # 이전 달이 없으면 있는 것
    assert default_base_ym([], date(2026, 11, 19)) is None
