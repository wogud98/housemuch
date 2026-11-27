"""대출 한도 계산(domain/loan_calc.py). 규정 수치는 실제 규칙 파일(knowledge/loan/rules.json)을 읽어 쓴다."""

import json
from datetime import date
from pathlib import Path

import pytest

from app.domain.loan_calc import (
    Area,
    Binding,
    Buyer,
    LoanInput,
    RuleError,
    calculate,
    classify_area,
    monthly_payment,
    principal_for_payment,
)

RULES = json.loads((Path(__file__).parents[3] / "knowledge" / "loan" / "rules.json").read_text())
TODAY = date(2026, 11, 23)
SEOUL = "1117010100"  # 서울 용산구(규제지역)
SUWON_GWONSEON = "4111310100"  # 수원 권선구(수도권 비규제)
DONGTAN = "4159710100"  # 화성 동탄구(2026-07-01 규제지역)
BUSAN = "2611010100"  # 부산 중구(지방)
EOK = 100_000_000
MAN = 10_000


def test_repayment_round_trip() -> None:
    p = principal_for_payment(1_000_000, 0.05, 30)
    assert monthly_payment(p, 0.05, 30) == pytest.approx(1_000_000)
    assert principal_for_payment(1_000_000, 0.0, 10) == 120_000_000  # 금리 0
    assert principal_for_payment(0, 0.05, 30) == 0


def test_area_classification_by_date() -> None:
    assert classify_area(RULES, SEOUL, TODAY) == (Area.REGULATED, "서울특별시 전역")
    assert classify_area(RULES, SUWON_GWONSEON, TODAY)[0] is Area.CAPITAL
    assert classify_area(RULES, BUSAN, TODAY)[0] is Area.LOCAL
    # 동탄구는 2026-07-01부터 규제지역
    assert classify_area(RULES, DONGTAN, date(2026, 6, 30))[0] is Area.CAPITAL
    assert classify_area(RULES, DONGTAN, date(2026, 7, 1))[0] is Area.REGULATED


def test_seoul_no_home_bound_by_ltv() -> None:
    # 모은 돈 3억, LTV 40% → P - 3억 ≤ 0.4P → P ≤ 5억(대출 2억). DSR(7% 기준) 한도는 그보다 크다
    r = calculate(LoanInput(SEOUL, savings=3 * EOK, annual_income=7_000 * MAN), RULES, TODAY)
    assert r.area is Area.REGULATED and r.ltv_rate == 0.40
    assert r.stress_rate == 0.03 and r.dsr_rate == pytest.approx(0.07)
    assert r.max_price == 5 * EOK and r.loan == 2 * EOK
    assert r.binding is Binding.LTV
    assert r.dsr_limit > 2 * EOK
    assert any("fsc.go.kr" in s.url for s in r.sources)


def test_seoul_cap_brackets() -> None:
    rich = 100 * EOK  # DSR이 막지 않게 소득을 크게
    # 모은 돈 15억: 15억 넘으면 총액 한도 4억 → 최대 19억
    r = calculate(LoanInput(SEOUL, savings=15 * EOK, annual_income=rich), RULES, TODAY)
    assert r.max_price == 19 * EOK and r.binding is Binding.CAP and r.loan_cap == 4 * EOK
    # 모은 돈 24억: 25억 넘으면 한도 2억 → 25억(한도 4억 구간 끝)까지가 더 크다
    r = calculate(LoanInput(SEOUL, savings=24 * EOK, annual_income=rich), RULES, TODAY)
    assert r.max_price == 26 * EOK and r.loan_cap == 2 * EOK
    # 모은 돈 5억: 15억 이하 구간 한도 6억과 LTV 40%(P ≤ 8.33억) 중 LTV
    r = calculate(LoanInput(SEOUL, savings=5 * EOK, annual_income=rich), RULES, TODAY)
    assert r.binding is Binding.LTV and 833_000_000 <= r.max_price <= 833_400_000


def test_first_home_gets_higher_ltv() -> None:
    base = LoanInput(SEOUL, savings=2 * EOK, annual_income=50 * EOK)
    no_home = calculate(base, RULES, TODAY)
    first = calculate(LoanInput(**{**base.__dict__, "buyer": Buyer.FIRST_HOME}), RULES, TODAY)
    assert first.ltv_rate == 0.70 and first.max_price > no_home.max_price
    assert any("전입" in n for n in first.notes)


def test_local_bound_by_dsr_with_provisional_note() -> None:
    # 지방: 스트레스 0.75%(예고 단계), 연소득 3천 → 1년 1,200만 → 월 100만을 4.75%로 30년
    r = calculate(LoanInput(BUSAN, savings=1 * EOK, annual_income=3_000 * MAN), RULES, TODAY)
    assert r.area is Area.LOCAL and r.stress_rate == 0.0075
    expected = principal_for_payment(1_000_000, 0.0475, 30)
    assert r.binding is Binding.DSR
    assert abs(r.loan - expected) < 2 * MAN
    assert r.loan_cap is None  # 지방은 총액 한도 없음
    assert any("예고" in n for n in r.notes)


def test_other_loans_reduce_dsr_limit() -> None:
    base = LoanInput(BUSAN, savings=1 * EOK, annual_income=3_000 * MAN)
    with_car = LoanInput(**{**base.__dict__, "other_monthly_payment": 500_000})
    a, b = calculate(base, RULES, TODAY), calculate(with_car, RULES, TODAY)
    assert b.dsr_limit == pytest.approx(a.dsr_limit / 2, rel=1e-3)  # 월 100만 중 50만이 남음
    # 다른 대출 상환액이 DSR 몫을 넘으면 대출 0, 모은 돈만큼
    over = calculate(
        LoanInput(**{**base.__dict__, "other_monthly_payment": 2_000_000}), RULES, TODAY
    )
    assert over.loan == 0 and over.max_price == 1 * EOK and over.binding is Binding.NONE


def test_product_ratio_lowers_stress() -> None:
    base = LoanInput(SEOUL, savings=1 * EOK, annual_income=5_000 * MAN)
    variable = calculate(base, RULES, TODAY)
    mixed = calculate(LoanInput(**{**base.__dict__, "product": "mixed_5y"}), RULES, TODAY)
    periodic = calculate(LoanInput(**{**base.__dict__, "product": "periodic_5y"}), RULES, TODAY)
    assert (variable.stress_rate, mixed.stress_rate, periodic.stress_rate) == (0.03, 0.024, 0.012)
    assert variable.dsr_limit < mixed.dsr_limit < periodic.dsr_limit


def test_local_stress_rule_ends_after_2026() -> None:
    # 지방 스트레스 금리 규정은 2026-12-31까지만 있다 → 그 뒤엔 계산하지 않고 규정 확인이 필요하다고 알린다
    with pytest.raises(RuleError):
        calculate(LoanInput(BUSAN, savings=EOK, annual_income=5_000 * MAN), RULES, date(2027, 1, 1))


def test_invalid_inputs() -> None:
    with pytest.raises(ValueError):
        calculate(LoanInput("11", savings=0, annual_income=0), RULES, TODAY)
    with pytest.raises(ValueError):
        calculate(LoanInput(SEOUL, savings=-1, annual_income=0), RULES, TODAY)
    with pytest.raises(ValueError):
        calculate(LoanInput(SEOUL, savings=0, annual_income=0, product="nope"), RULES, TODAY)


# ── 서민·실수요자 단계(규제지역 LTV 60%, 금융위 「10.15 대책」 FAQ 주5, research/A L6) ──────────
def _seoul(savings: int, income: int, **kw: object) -> LoanInput:
    return LoanInput(SEOUL, savings=savings, annual_income=income, **kw)  # type: ignore[arg-type]


def test_low_income_owner_gets_60_percent_in_regulated_area() -> None:
    # 모은 돈 2억, 소득 8천만, 집 없는 세대주: P - 2억 ≤ 0.6P → P ≤ 5억(대출 3억, DSR 한도 약 4억 안)
    r = calculate(_seoul(2 * EOK, 8_000 * MAN, no_home_household_head=True), RULES, TODAY)
    assert r.ltv_rate == 0.6 and r.max_price == 5 * EOK and r.binding is Binding.LTV
    assert any("서민·실수요자" in n for n in r.notes)
    assert any("85466" in s.url for s in r.sources)  # 근거: 10.15 대책 FAQ


def test_low_income_owner_needs_every_condition() -> None:
    # 세대주가 아니거나(모르면 False) 소득이 9천만원을 넘으면 기본 40%: P ≤ 2억/0.6 ≈ 3.33억
    for inp in (
        _seoul(2 * EOK, 8_000 * MAN),
        _seoul(2 * EOK, 9_000 * MAN + 1, no_home_household_head=True),
    ):
        r = calculate(inp, RULES, TODAY)
        assert r.ltv_rate == 0.4
        assert r.max_price == pytest.approx(int(2 * EOK / 0.6), abs=MAN)


def test_low_income_owner_stops_at_house_price_limit() -> None:
    # 모은 돈 3.6억, 소득 9천만: 60%면 9억까지 되지만 단계는 집값 8억 이하에만 → 8억에서 멈춘다
    # (8억 넘는 집은 40%: P ≤ 3.6억/0.6 = 6억이라 그보다 비싼 집은 안 됨)
    r = calculate(_seoul(36_000 * MAN, 9_000 * MAN, no_home_household_head=True), RULES, TODAY)
    assert r.max_price == 8 * EOK and r.ltv_rate == 0.6


def test_first_home_keeps_70_percent_with_household_head() -> None:
    r = calculate(
        _seoul(2 * EOK, 8_000 * MAN, buyer=Buyer.FIRST_HOME, no_home_household_head=True),
        RULES,
        TODAY,
    )
    assert r.ltv_rate == 0.7


def test_unknown_eligibility_is_rejected_not_ignored() -> None:
    rules = json.loads(json.dumps(RULES))
    tier = next(x for x in rules["ltv"] if x.get("tier") == "low_income_owner")
    tier["eligibility"]["max_net_assets"] = 1  # 계산기가 모르는 요건
    with pytest.raises(RuleError):
        calculate(_seoul(2 * EOK, 8_000 * MAN, no_home_household_head=True), rules, TODAY)
