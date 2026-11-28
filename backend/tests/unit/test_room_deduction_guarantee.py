"""디딤돌 방공제와 HF 구입자금보증(2026-11-28 원문 확인).
- 수도권 아파트 방공제 의무(2024.12.2~)는 일반·생애최초·2자녀·신혼가구 디딤돌·신혼부부전용만. 신생아 특례·청년 주택드림·
  전세사기 전용은 대상 아님(nhuf 각 상품 FAQ, 공지 N1267 첨부 FAQ)
- 보증에 가입하면 빼지 않지만 보증마다 집값 상한: 일반 3억원·생애최초 6억원(업무처리기준 제6장 4, 내집마련 디딤돌 FAQ),
  전세사기피해자 특례 5억원(nhuf 전세사기피해자 특례구입자금보증)
- 의무 대상이어도 부부합산 연소득 4천만원 이하가 3억원 이하 집을 사면 제외
기대값은 규칙 값으로 손계산(주석에 식)."""

import json
from dataclasses import replace
from datetime import date
from pathlib import Path

from app.domain.loan_calc import LoanInput
from app.domain.policy_loans import (
    HomeStatus,
    HouseType,
    PolicyResult,
    Situation,
    Status,
    evaluate,
)

RULES = json.loads((Path(__file__).parents[3] / "knowledge" / "loan" / "rules.json").read_text())
TODAY = date(2026, 11, 28)
SEOUL = "1117010100"
BUSAN = "2611010100"
EOK = 100_000_000
MAN = 10_000

KNOWN = Situation(
    home=HomeStatus.NO_HOME,
    household_head=True,
    under30_single_head=False,
    net_assets_ok=True,
    house_type=HouseType.APARTMENT,
    area_m2=84,
)


def _run(region: str, savings: int, income: int, s: Situation) -> dict[str, PolicyResult]:
    results = evaluate(LoanInput(region, savings=savings, annual_income=income), s, RULES, TODAY)
    return {r.key: r for r in results}


def _deducted(r: PolicyResult) -> bool:
    return any(n.startswith("방공제:") for n in r.notes)


def test_newborn_first_home_in_seoul_is_not_deducted_up_to_six_eok() -> None:
    # 서울 아파트, 모은 돈 2억, 소득 1억, 신생아·생애최초: 생애최초 특례보증(6억원까지)이라 방공제 없음
    # P - 2억 ≤ min(0.7P, 4억) → 한도 4억에서 P = 6억(6억 + 1원부터는 보증 상한을 넘어 방공제 → 불가)
    s = replace(KNOWN, newborn=True, dual_income=False, first_home=True)
    nb = _run(SEOUL, 2 * EOK, EOK, s)["newborn"]
    assert nb.status is Status.OK and nb.max_price == 6 * EOK and nb.binding == "limit"
    assert not _deducted(nb)
    assert any("구입자금보증에 가입했을 때" in n for n in nb.notes)
    assert any("hf.go.kr" in ref.url for ref in nb.sources)


def test_fraud_victim_didimdol_in_seoul_is_not_deducted() -> None:
    # 전세사기 전용(LTV 80%, 집값 상한 5억 = 특례보증 상한): 서울 아파트여도 방공제 없음. P - 1억 ≤ 0.8P → 5억
    s = replace(KNOWN, fraud_victim=True)
    fr = _run(SEOUL, EOK, 5_000 * MAN, s)["fraud_victim_didimdol"]
    assert fr.status is Status.OK and fr.max_price == 5 * EOK
    assert not _deducted(fr)


def test_general_guarantee_cap_deducts_outside_capital_too() -> None:
    # 부산(지방) 아파트 일반 디딤돌, 모은 돈 1.2억, 소득 5천만: 3억원 넘으면 일반보증 불가 → 방공제 2,800만원
    # 3억 넘는 쪽: P - 1.2억 ≤ 0.7P - 0.28억 → P ≤ 3.0667억(만원 단위 내림 306,660,000). 예전엔 한도 2억에서 3.2억
    r = _run(BUSAN, 12_000 * MAN, 5_000 * MAN, KNOWN)["didimdol"]
    assert r.status is Status.OK and r.max_price == 306_660_000 and r.binding == "ltv"
    assert any("보증 상한 3억원을 넘어 2,800만원" in n for n in r.notes)


def test_capital_apartment_low_income_cheap_house_is_exempt() -> None:
    # 서울 아파트 일반 디딤돌(의무 대상), 부부합산 소득 3,500만원(4천만원 이하): 3억원 이하 집은 방공제 제외
    # 모은 돈 1억: P - 1억 ≤ min(0.7P, 한도 2억) → P = 3억(3억 + 1원부터는 의무 적용 → 0.7P - 0.55억이라 불가)
    r = _run(SEOUL, EOK, 3_500 * MAN, KNOWN)["didimdol"]
    assert r.status is Status.OK and r.max_price == 3 * EOK
    assert not _deducted(r)


def test_capital_apartment_mandated_product_is_deducted() -> None:
    # 같은 조건에 소득 5천만원이면 의무 적용: P - 0.9억 ≤ 0.7P - 0.55억 → P ≤ 1.1667억(만원 단위 내림)
    r = _run(SEOUL, 9_000 * MAN, 5_000 * MAN, KNOWN)["didimdol"]
    assert r.status is Status.OK and r.max_price == 116_660_000
    assert any("수도권 아파트라 5,500만원" in n for n in r.notes)
