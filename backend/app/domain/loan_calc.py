"""대출 한도로 살 수 있는 최대 집값 계산(주택 구입 목적 주담대). ADR-0004.

규정 수치는 knowledge/loan/rules.json에만 있고, 이 모듈은 그 값을 받아 계산만 한다(코드에 규정 숫자를 쓰지 않는다).

살 수 있는 최대 집값 P는 다음을 만족하는 가장 큰 값이다.
    필요한 대출 = P - 모은 돈 ≤ min(LTV 한도 = P x LTV, 총액 한도(P 구간별), DSR 한도)
- DSR 한도: (연소득 x DSR 비율 - 다른 대출의 1년 상환액)을, (금리 + 스트레스 금리 x 상품별 적용비율)로
  원리금균등 상환할 때 갚을 수 있는 원금.
- P가 커질수록 "필요한 대출 - LTV 한도"는 커지고 총액 한도는 작아지므로, 조건을 만족하는 P는 [0, 최대값] 한 구간이다.
  그래서 이분 탐색으로 최대값을 찾는다.

금액은 원 단위 정수, 비율·금리는 소수(0.04 = 4%).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from enum import StrEnum
from typing import Any


class Buyer(StrEnum):
    NO_HOME = "no_home"  # 무주택(처분조건부 1주택 포함)
    FIRST_HOME = "first_home"  # 생애최초


class Area(StrEnum):
    REGULATED = "regulated"  # 규제지역(조정대상·투기과열)
    CAPITAL = "capital"  # 수도권 비규제지역
    LOCAL = "local"  # 지방(수도권 밖)


class Binding(StrEnum):
    """대출 가능액을 정한 한도."""

    LTV = "ltv"
    CAP = "cap"
    DSR = "dsr"
    NONE = "none"  # 대출 없이 모은 돈으로 충분


class RuleError(ValueError):
    """규칙 파일에서 이 날짜·지역·조건에 맞는 규정을 찾지 못함."""


@dataclass(frozen=True)
class LoanInput:
    region_code: str  # 법정동 코드 10자리
    savings: int  # 모은 돈(원)
    annual_income: int  # 연소득(원, 부부 합산 가능)
    other_monthly_payment: int = 0  # 매달 갚는 다른 대출 원리금(원)
    buyer: Buyer = Buyer.NO_HOME
    rate: float = 0.04  # 실제 대출 금리(연)
    product: str = "variable"  # rules.json products 키
    years: int = 30  # 만기(년)


@dataclass(frozen=True)
class RuleRef:
    title: str
    url: str


@dataclass(frozen=True)
class LoanResult:
    max_price: int  # 살 수 있는 최대 집값(원)
    loan: int  # 그때 필요한 대출(원)
    binding: Binding
    area: Area
    area_name: str | None  # 규제지역이면 지정 이름(예: 서울특별시 전역)
    ltv_rate: float
    loan_cap: int | None  # 그 집값 구간의 총액 한도(없으면 None)
    dsr_limit: int  # DSR로 빌릴 수 있는 최대 원금
    dsr_ratio: float
    stress_rate: float  # 더한 스트레스 금리(적용비율 반영)
    dsr_rate: float  # DSR 계산에 쓴 금리 = 금리 + 스트레스 금리
    monthly_payment: int  # 필요한 대출을 실제 금리로 갚을 때 월 상환액
    rules_version: str
    notes: list[str] = field(default_factory=list)  # 화면에 보여 줄 주의 문구(예고 단계 규정 등)
    sources: list[RuleRef] = field(default_factory=list)


def _d(s: str | None) -> date | None:
    return date.fromisoformat(s) if s else None


def _active(rule: dict[str, Any], on: date) -> bool:
    start, end = _d(rule.get("from")), _d(rule.get("to"))
    return (start is None or start <= on) and (end is None or on <= end)


def area_prefixes(rules: dict[str, Any], on: date) -> tuple[list[str], list[str]]:
    """(그날 효력이 있는 규제지역 코드 앞자리, 수도권 코드 앞자리). classify_area와 같은 판정을 DB에서 할 때 쓴다."""
    areas = rules["areas"]
    regulated = [str(r["prefix"]) for r in areas["regulated"] if _active(r, on)]
    return regulated, [str(p) for p in areas["capital_code_prefixes"]]


def classify_area(rules: dict[str, Any], region_code: str, on: date) -> tuple[Area, str | None]:
    """규제지역 → 수도권 → 지방 순으로 판정한다(규제지역 목록은 코드 앞자리로 맞춘다)."""
    areas = rules["areas"]
    for r in areas["regulated"]:
        if region_code.startswith(r["prefix"]) and _active(r, on):
            return Area.REGULATED, str(r["name"])
    if any(region_code.startswith(p) for p in areas["capital_code_prefixes"]):
        return Area.CAPITAL, None
    return Area.LOCAL, None


def _pick(items: list[dict[str, Any]], on: date, **match: str) -> dict[str, Any]:
    for it in items:
        ok = all(
            (it.get(k) == v) if k != "area_in" else (v in it["areas"]) for k, v in match.items()
        )
        if ok and _active(it, on):
            return it
    raise RuleError(f"맞는 규정 없음: {match}, {on}")


def _cap_for(rules: dict[str, Any], area: Area, price: int, on: date) -> int | None:
    for c in rules["loan_caps"]:
        if area.value in c["areas"] and _active(c, on):
            for b in c["brackets"]:
                if b["price_max"] is None or price <= b["price_max"]:
                    return int(b["cap"])
    return None


def monthly_payment(principal: float, annual_rate: float, years: int) -> float:
    """원리금균등 월 상환액."""
    n = years * 12
    r = annual_rate / 12
    if r == 0:
        return principal / n
    return principal * r / (1 - (1 + r) ** -n)


def principal_for_payment(payment: float, annual_rate: float, years: int) -> float:
    """월 상환액으로 갚을 수 있는 원금(원리금균등의 역산)."""
    if payment <= 0:
        return 0.0
    n = years * 12
    r = annual_rate / 12
    if r == 0:
        return payment * n
    return payment * (1 - (1 + r) ** -n) / r


def calculate(inp: LoanInput, rules: dict[str, Any], on: date) -> LoanResult:
    if not (len(inp.region_code) == 10 and inp.region_code.isdigit()):
        raise ValueError("region_code는 숫자 10자리")
    if inp.savings < 0 or inp.annual_income < 0 or inp.other_monthly_payment < 0:
        raise ValueError("금액은 0 이상")
    if not 0 <= inp.rate < 1 or inp.years <= 0:
        raise ValueError("금리·만기 범위 오류")
    products = rules["products"]
    if inp.product not in products:
        raise ValueError(f"알 수 없는 상품: {inp.product}")

    sources = rules["sources"]
    used: list[str] = []
    notes: list[str] = []

    area, area_name = classify_area(rules, inp.region_code, on)
    ltv_rule = _pick(rules["ltv"], on, area=area.value, buyer=inp.buyer.value)
    used.append(ltv_rule["source"])
    ltv = float(ltv_rule["rate"])
    if ltv_rule.get("note"):
        notes.append(f"LTV: {ltv_rule['note']}")

    stress_rule = _pick(rules["stress"], on, area_in=area.value)
    used += [stress_rule["source"], stress_rule["ratios_source"]]
    ratio = float(stress_rule["ratios"][inp.product])
    stress = float(stress_rule["rate"]) * ratio
    if stress_rule.get("provisional"):
        notes.append(f"스트레스 금리: {stress_rule['note']}")

    dsr_ratio = float(rules["dsr"]["bank_limit"])
    used.append(rules["dsr"]["source"])
    dsr_rate = inp.rate + stress
    yearly_room = inp.annual_income * dsr_ratio - inp.other_monthly_payment * 12
    dsr_limit = int(principal_for_payment(yearly_room / 12, dsr_rate, inp.years))

    def loan_limit(price: int) -> tuple[int, Binding, int | None]:
        cap = _cap_for(rules, area, price, on)
        options = [(int(price * ltv), Binding.LTV), (dsr_limit, Binding.DSR)]
        if cap is not None:
            options.append((cap, Binding.CAP))
        amount, why = min(options, key=lambda o: o[0])
        return max(amount, 0), why, cap

    def feasible(price: int) -> bool:
        return price - inp.savings <= loan_limit(price)[0]

    # 이분 탐색(1만 원 단위). 위쪽 끝: 모은 돈 + 가장 큰 가능 대출의 넉넉한 상한
    step = 10_000
    lo = inp.savings // step * step
    hi = lo + max(dsr_limit, 0) + 10 * step
    if ltv < 1:
        hi = max(hi, int(inp.savings / (1 - ltv)) + step)
    while hi - lo > step:
        mid = (lo + hi) // 2 // step * step
        if mid <= lo:
            break
        if feasible(mid):
            lo = mid
        else:
            hi = mid
    max_price = lo
    loan = max(max_price - inp.savings, 0)
    _, binding, cap = loan_limit(max_price)
    if loan == 0:
        binding = Binding.NONE
    if cap is not None:
        used.append(next(c["source"] for c in rules["loan_caps"] if area.value in c["areas"]))
    if area is Area.REGULATED:
        used.append(
            next(r["source"] for r in rules["areas"]["regulated"] if r["name"] == area_name)
        )

    refs: list[RuleRef] = []
    for key in dict.fromkeys(used):  # 순서 유지 중복 제거
        refs.append(RuleRef(title=sources[key]["title"], url=sources[key]["url"]))

    return LoanResult(
        max_price=max_price,
        loan=loan,
        binding=binding,
        area=area,
        area_name=area_name,
        ltv_rate=ltv,
        loan_cap=cap,
        dsr_limit=max(dsr_limit, 0),
        dsr_ratio=dsr_ratio,
        stress_rate=round(stress, 6),
        dsr_rate=round(dsr_rate, 6),
        monthly_payment=int(round(monthly_payment(loan, inp.rate, inp.years))) if loan else 0,
        rules_version=str(rules["version"]),
        notes=notes,
        sources=refs,
    )
