"""실거래 응답 값 파싱 테스트. 형식은 공개 자료 기준이며, 실제 응답으로 다시 검증한다(T-004)."""

from decimal import Decimal

import pytest

from app.domain.housing import RegionLevel, region_code_at
from app.domain.trade_parsing import (
    DealKind,
    parse_amount_manwon,
    parse_area_m2,
    parse_canceled,
    parse_deal_kind,
    parse_floor,
)


@pytest.mark.parametrize(
    ("raw", "won"),
    [("96,000", 960_000_000), ("  1,234,567 ", 12_345_670_000), ("500", 5_000_000)],
)
def test_amount_manwon_to_won(raw: str, won: int) -> None:
    assert parse_amount_manwon(raw) == won


@pytest.mark.parametrize("bad", ["", "9.5", "-100", "약 1억"])
def test_invalid_amount_is_rejected(bad: str) -> None:
    with pytest.raises(ValueError):
        parse_amount_manwon(bad)


def test_area_is_rounded_to_two_decimals() -> None:
    assert parse_area_m2("84.9712") == Decimal("84.97")


@pytest.mark.parametrize("bad", ["", "0", "-3", "넓음"])
def test_invalid_area_is_rejected(bad: str) -> None:
    with pytest.raises(ValueError):
        parse_area_m2(bad)


@pytest.mark.parametrize(
    ("raw", "expected"), [("O", True), (" o ", True), ("", False), (None, False)]
)
def test_canceled_flag(raw: str | None, expected: bool) -> None:
    assert parse_canceled(raw) is expected


@pytest.mark.parametrize(
    ("raw", "kind"),
    [
        ("중개거래", DealKind.BROKERED),
        ("직거래", DealKind.DIRECT),
        ("", DealKind.UNKNOWN),
        (None, DealKind.UNKNOWN),
    ],
)
def test_deal_kind(raw: str | None, kind: DealKind) -> None:
    assert parse_deal_kind(raw) is kind


def test_floor_allows_basement_and_missing() -> None:
    assert parse_floor("12") == 12
    assert parse_floor("-1") == -1
    assert parse_floor("") is None


def test_region_code_roll_up() -> None:
    code = "3020011100"
    assert region_code_at(code, RegionLevel.DONG) == "3020011100"
    assert region_code_at(code, RegionLevel.SIGUNGU) == "3020000000"
    assert region_code_at(code, RegionLevel.SIDO) == "3000000000"


@pytest.mark.parametrize("bad", ["30200", "302001160A", ""])
def test_invalid_region_code_is_rejected(bad: str) -> None:
    with pytest.raises(ValueError):
        region_code_at(bad, RegionLevel.SIDO)


def test_code_range_covers_all_child_codes() -> None:
    from app.domain.housing import code_range

    lo, hi = code_range("30200")
    assert lo <= "3020011100" <= hi  # 봉명동
    assert lo <= "3020000000" <= hi  # 유성구 자신
    assert not (lo <= "3021000000" <= hi)  # 다른 구
    assert code_range("3020011100") == ("3020011100", "3020011100")
    with pytest.raises(ValueError):
        code_range("30a")
