"""정책대출 계산(domain/policy_loans.py). 규정 수치는 실제 규칙 파일을 읽어 쓴다.
기대값은 규칙 값으로 손계산한 것(주석에 식). 근거: specs/003-loan-conditions/research(B·C·E)."""

import json
from dataclasses import replace
from datetime import date
from pathlib import Path

import pytest

from app.domain.loan_calc import LoanInput
from app.domain.policy_loans import (
    HomeStatus,
    HouseType,
    PolicyResult,
    Situation,
    Status,
    evaluate,
    solve_max_price,
)

RULES = json.loads((Path(__file__).parents[3] / "knowledge" / "loan" / "rules.json").read_text())
TODAY = date(2026, 11, 27)
SEOUL = "1117010100"  # 규제지역
BUSAN = "2611010100"  # 지방(광역시)
EOK = 100_000_000
MAN = 10_000

# 자격을 모두 알려 준 무주택 세대주(아파트 84㎡)
KNOWN = Situation(
    home=HomeStatus.NO_HOME,
    household_head=True,
    under30_single_head=False,
    net_assets_ok=True,
    house_type=HouseType.APARTMENT,
    area_m2=84,
)


def _by_key(results: list[PolicyResult]) -> dict[str, PolicyResult]:
    return {r.key: r for r in results}


def _run(region: str, savings: int, income: int, s: Situation) -> dict[str, PolicyResult]:
    return _by_key(
        evaluate(LoanInput(region, savings=savings, annual_income=income), s, RULES, TODAY)
    )


def test_solve_max_price_finds_largest_feasible_price() -> None:
    # 대출 = min(0.5P, 1억): 모은 돈 1억이면 P ≤ 2억
    price, loan, why = solve_max_price(
        EOK, 10 * EOK, lambda p: min((p // 2, "ltv"), (EOK, "limit"))
    )
    assert (price, loan) == (2 * EOK, EOK) and why in ("ltv", "limit")
    # 상품 집값 상한에 먼저 닿으면 price
    assert solve_max_price(EOK, 15_000 * MAN, lambda p: (p, "ltv"))[2] == "price"
    # 대출이 필요 없으면 none
    assert solve_max_price(3 * EOK, 2 * EOK, lambda p: (0, "ltv"))[1:] == (0, "none")


def test_didimdol_general_stops_at_product_limit() -> None:
    # 부산, 모은 돈 1억, 소득 5천만: 한도 2억 → P ≤ 3억(LTV 70%면 3.33억까지라 한도가 먼저)
    r = _run(BUSAN, EOK, 5_000 * MAN, KNOWN)["didimdol"]
    assert r.status is Status.OK
    assert (r.max_price, r.loan, r.binding) == (3 * EOK, 2 * EOK, "limit")
    assert r.ltv_rate == 0.7 and r.rate == pytest.approx(0.038)  # 4천만~7천만 30년 3.80%
    assert any("nhuf.molit.go.kr" in s.url for s in r.sources)


def test_first_home_sees_better_products_first() -> None:
    s = replace(KNOWN, first_home=True)
    res = evaluate(LoanInput(BUSAN, savings=EOK, annual_income=5_000 * MAN), s, RULES, TODAY)
    keys = [r.key for r in res]
    # 보금자리론(생애최초 LTV 80%, 한도 4.2억): P - 1억 ≤ 0.8P → 5억. 디딤돌 생애최초(한도 2.4억) 3.4억
    by = _by_key(res)
    assert keys[0] == "bogeumjari" and by["bogeumjari"].max_price == 5 * EOK
    assert by["bogeumjari"].ltv_rate == 0.8 and by["bogeumjari"].binding == "ltv"
    assert by["didimdol_first_home"].max_price == 34_000 * MAN
    assert by["didimdol"].rate == pytest.approx(0.036)  # 3.80% - 생애최초 우대 0.2%p


def test_newborn_in_seoul_deducts_room_amount() -> None:
    # 서울 아파트, 모은 돈 2억, 소득 1억, 신생아: 대출 = min(0.7P - 5,500만(방공제), 4억)
    # P - 2억 ≤ 0.7P - 0.55억 → P ≤ 4.8333억
    s = replace(KNOWN, newborn=True, dual_income=False)
    by = _run(SEOUL, 2 * EOK, EOK, s)
    nb = by["newborn"]
    assert nb.status is Status.OK and nb.max_price == 483_330_000 and nb.binding == "ltv"
    assert nb.rate == pytest.approx(0.032)  # 8.5천만~1억 30년 3.20%
    assert any("방공제" in n for n in nb.notes) and any("신생아 특례" in n for n in nb.notes)
    assert any("law.go.kr" in s.url for s in nb.sources)
    # 보금자리론은 소득 7천만원 초과(신혼·자녀 없음)라 불가
    assert by["bogeumjari"].status is Status.NO


def test_newborn_dual_income_needs_each_income() -> None:
    s = replace(KNOWN, newborn=True, dual_income=True)
    assert _run(SEOUL, 2 * EOK, 18_000 * MAN, s)["newborn"].status is Status.CHECK
    s2 = replace(s, applicant_income=14_000 * MAN, spouse_income=4_000 * MAN)
    r = _run(SEOUL, 2 * EOK, 18_000 * MAN, s2)["newborn"]
    assert r.status is Status.NO  # 한 사람이 1.3억원 초과
    # 맞벌이인지 모르는데 합산 1.3억원 초과 → 맞벌이인지 확인
    s3 = replace(KNOWN, newborn=True)
    assert _run(SEOUL, 2 * EOK, 15_000 * MAN, s3)["newborn"].status is Status.CHECK


def test_newlywed_single_income_special() -> None:
    # 합산 9천만(8.5천만 초과) + 신청인 5천만(6천만 이하): 최고금리 4.15% + 0.3%p - 신혼 우대 0.2%p = 4.25%
    base = replace(KNOWN, newlywed=True)
    r = _run(BUSAN, EOK, 9_000 * MAN, replace(base, applicant_income=5_000 * MAN))[
        "didimdol_newlywed"
    ]
    assert r.status is Status.OK and r.rate == pytest.approx(0.0425)
    assert any("1인 소득 특례" in n for n in r.notes)
    unknown = _run(BUSAN, EOK, 9_000 * MAN, base)["didimdol_newlywed"]
    assert unknown.status is Status.CHECK and "신청인 본인 소득" in unknown.reasons[0]
    over = _run(BUSAN, EOK, 9_000 * MAN, replace(base, applicant_income=7_000 * MAN))
    assert over["didimdol_newlywed"].status is Status.NO


def test_bogeumjari_regulated_area_and_real_demand() -> None:
    s = replace(KNOWN, newlywed=True)
    # 소득 8천만(실수요자 아님): 규제지역 아파트 LTV 60%, 금리 5.20% + 규제 0.2%p = 5.40% → P - 2억 ≤ 0.6P → 5억
    r = _run(SEOUL, 2 * EOK, 8_000 * MAN, s)["bogeumjari"]
    assert (r.ltv_rate, r.max_price, r.binding) == (0.6, 5 * EOK, "ltv")
    assert r.rate == pytest.approx(0.054)
    # 소득 6천만(실수요자): 차감 없이 70%, 신혼 우대 0.3%p → 5.10%. 한도 3.6억 → P ≤ 5.6억
    r2 = _run(SEOUL, 2 * EOK, 6_000 * MAN, s)["bogeumjari"]
    assert (r2.ltv_rate, r2.max_price, r2.binding) == (0.7, 56_000 * MAN, "limit")
    assert r2.rate == pytest.approx(0.051)


def test_unknown_conditions_are_check_not_ok() -> None:
    r = _run(BUSAN, EOK, 5_000 * MAN, Situation())["didimdol"]
    assert r.status is Status.CHECK
    assert any("세대주" in x for x in r.reasons) and any("순자산" in x for x in r.reasons)
    bg = _run(BUSAN, EOK, 5_000 * MAN, Situation())["bogeumjari"]
    assert any("주택 유형을 몰라" in n for n in bg.notes)  # 아파트가 아닌 집으로(낮은 LTV·방공제)


def test_unknown_area_is_a_house_condition_not_a_check() -> None:
    # 면적은 살 집의 조건: 모르면 "85㎡ 이하 집일 때" 최대 집값으로 계산하고 알린다(확인 필요로 빼지 않음)
    r = _run(BUSAN, EOK, 5_000 * MAN, replace(KNOWN, area_m2=None))["didimdol"]
    assert r.status is Status.OK and r.max_price == 3 * EOK
    assert any("85㎡ 이하 집만" in n for n in r.notes)


def test_owning_a_home_rules_out_policy_loans() -> None:
    s = replace(KNOWN, home=HomeStatus.ONE_HOME)
    by = _run(BUSAN, EOK, 5_000 * MAN, s)
    assert by["didimdol"].status is Status.NO and by["bogeumjari"].status is Status.NO
    # 안 되는 것은 목록 뒤로
    res = evaluate(LoanInput(BUSAN, savings=EOK, annual_income=5_000 * MAN), s, RULES, TODAY)
    assert all(r.status is Status.NO for r in res)


def test_rules_data_is_consistent() -> None:
    pl = RULES["policy_loans"]
    sources = RULES["sources"]
    for name, rows in pl["didimdol"]["rate_tables"].items():
        incomes = [r["income_max"] for r in rows]
        assert incomes == sorted(incomes), name
        for r in rows:
            by_term = [r["rates"][t] for t in ("10", "15", "20", "30")]
            assert by_term == sorted(by_term) and all(0 < x < 0.1 for x in by_term), name
    for p in pl["didimdol"]["products"]:
        assert p.get("source", pl["didimdol"]["source"]) in sources
        assert p["rate_table"] in pl["didimdol"]["rate_tables"]
    for key in ("source", "standard_source", "faq_source", "rate_source"):
        assert pl["bogeumjari"][key] in sources
    rd = pl["room_deduction"]
    assert (
        rd["amounts"]["seoul"]
        > rd["amounts"]["overcrowded"]
        > rd["amounts"]["metro"]
        > rd["amounts"]["other"]
    )


# ── 교차 대조(research/F) 반영 ────────────────────────────────────────────
def test_newlywed_exclusive_preference_is_children_only() -> None:
    # 신혼부부전용 금리우대는 자녀 수뿐: 자녀 없으면 표 금리 그대로(4천만~7천만 30년 3.50%), 2자녀면 0.5%p
    s = replace(KNOWN, newlywed=True, first_home=True)
    assert _run(BUSAN, EOK, 5_000 * MAN, s)["newlywed_exclusive"].rate == pytest.approx(0.035)
    s2 = replace(s, children=2)
    assert _run(BUSAN, EOK, 5_000 * MAN, s2)["newlywed_exclusive"].rate == pytest.approx(0.030)


def test_fraud_victim_products() -> None:
    s = replace(KNOWN, fraud_victim=True)
    # 전세사기 전용 디딤돌: 표 금리 2.70%(4천만~7천만 30년), 생애최초면 우대 0.2%p
    assert _run(BUSAN, EOK, 5_000 * MAN, s)["fraud_victim_didimdol"].rate == pytest.approx(0.027)
    assert _run(BUSAN, EOK, 5_000 * MAN, replace(s, first_home=True))[
        "fraud_victim_didimdol"
    ].rate == pytest.approx(0.025)
    # 보금자리론 전세사기피해자(서울): LTV 80%·DTI 100%·규제지역 가산 없음, 우대 1.0%p → 4.20%. 한도 4억 → P ≤ 6억
    bg = _run(SEOUL, 2 * EOK, 5_000 * MAN, s)["bogeumjari"]
    assert (bg.ltv_rate, bg.max_price, bg.binding) == (0.8, 6 * EOK, "limit")
    assert bg.rate == pytest.approx(0.042)
    assert not any("방공제" in n for n in bg.notes)  # 소액보증금까지 특례보증으로


def test_room_deduction_amounts_by_named_region() -> None:
    # 평택(법령에 이름이 적힌 수도권 도시) 아파트 디딤돌: 광역시 등 금액 2,800만원
    s = replace(KNOWN, newborn=True, dual_income=False)
    pt = _run("4122010100", 2 * EOK, EOK, s)["newborn"]
    assert any("2,800만원" in n for n in pt.notes)
    # 기장군(광역시의 군) 연립·다세대 보금자리론: 그 밖의 지역 2,500만원
    row = replace(KNOWN, house_type=HouseType.ROWHOUSE)
    gj = _run("2671025000", EOK, 5_000 * MAN, row)["bogeumjari"]
    assert any("2,500만원" in n for n in gj.notes)
