"""정책대출 계산: 주택도시기금 디딤돌 계열·한국주택금융공사 보금자리론(specs/003-loan-conditions).

규정 숫자는 knowledge/loan/rules.json의 policy_loans에만 있다(ADR-0004). 이 모듈은 사용자 상황(Situation)으로
상품마다 자격을 판정하고, 은행 계산(loan_calc)과 같은 방식(이분 탐색)으로 살 수 있는 최대 집값을 구한다.
값마다 근거(원문 인용)는 specs/003-loan-conditions/research(B·C·E)에 있다.

결과 상태는 셋:
- ok: 알려 준 상황으로 자격이 확인됨
- check: 모르는 조건이 남음(reasons = 확인할 조건). 모르는 조건을 "된다"로 계산해 한도를 부풀리지 않기 위해
- no: 자격이 안 됨(reasons = 이유)
원문으로 확인하지 못한 규정은 결과를 부풀리지 않는 쪽으로 계산하고 notes로 알린다(plan.md "보수적으로 두는 것").

최대 집값 P는 "필요한 대출 P - 모은 돈 ≤ min(상품 한도, P×LTV - 방공제(P), DTI 한도)"를 만족하는 가장 큰 값이다.
P가 커질수록 왼쪽은 1씩, 오른쪽은 LTV(<1)씩만 커지고 방공제는 커지기만 하므로 가능한 P는 0부터 한 구간이다.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from enum import StrEnum
from typing import Any

from app.domain.loan_calc import (
    Area,
    LoanInput,
    RuleRef,
    classify_area,
    monthly_payment,
    principal_for_payment,
)


class HomeStatus(StrEnum):
    NO_HOME = "no_home"  # 세대원 전원 무주택
    DISPOSAL_ONE = "disposal_one"  # 1주택이지만 기존 집을 팔 조건(처분조건부·일시적 2주택)
    ONE_HOME = "one_home"  # 1주택 유지
    MULTI = "multi"  # 2주택 이상


class HouseType(StrEnum):
    APARTMENT = "apartment"
    ROWHOUSE = "rowhouse"  # 연립·다세대
    DETACHED = "detached"  # 단독·다가구
    OFFICETEL = "officetel"


class Status(StrEnum):
    OK = "ok"
    CHECK = "check"
    NO = "no"


@dataclass(frozen=True)
class Situation:
    """대출 조건을 바꾸는 상황. 저장하지 않는다(AGENTS.md). None = 모름."""

    home: HomeStatus = HomeStatus.NO_HOME
    household_head: bool | None = None  # 세대주인가
    # 세대원 전원이 평생 집을 가진 적 없음. None = 모름: 생애최초가 조건인 상품은 확인 필요로, 높아지는 LTV·한도·우대는 적용 안 함
    first_home: bool | None = False
    newlywed: bool = False  # 혼인신고 7년 이내 또는 3개월 안 결혼 예정
    newborn: bool = False  # 2년 안 출산·입양(2023-01-01 이후 출생, 태아 제외)
    children: int = 0  # 만 19세 미만 자녀 수
    single_parent: bool = False
    disabled: bool = False  # 장애인 가구(상이 국가유공자 포함)
    multicultural: bool = False
    fraud_victim: bool = False  # 전세사기피해자 결정을 받음
    youth_dream: bool = (
        False  # 청년 주택드림 청약통장 당첨 요건(당첨 시 만 39세 이하, 1년·1천만원 이상)
    )
    dual_income: bool | None = None  # 맞벌이
    applicant_income: int | None = None  # 신청인 본인 연소득(신혼 1인 소득 특례·맞벌이 판정)
    spouse_income: int | None = None
    net_assets_ok: bool | None = None  # 부부합산 순자산이 기준(2026년 5.11억원) 이하
    under30_single_head: bool | None = None  # 만 30세 미만 단독세대주
    house_type: HouseType | None = None
    area_m2: float | None = None  # 전용면적


@dataclass(frozen=True)
class PolicyResult:
    key: str
    name: str
    family: str  # didimdol | bogeumjari
    status: Status
    reasons: list[str]
    max_price: int | None = None
    loan: int | None = None
    binding: str | None = None  # ltv | limit | dti | price | none
    ltv_rate: float | None = None
    limit: int | None = None
    rate: float | None = None  # 표시 금리(우대·가산 반영)
    years: int | None = None
    monthly_payment: int | None = None
    notes: list[str] = field(default_factory=list)
    sources: list[RuleRef] = field(default_factory=list)
    # 살 집의 전용면적 상한(㎡). 없으면 면적 제한 없음. 지도는 이 크기 이하 거래에만 이 최대 집값을 쓴다
    # (수도권 밖 읍·면의 더 넓은 상한은 지역마다 판정할 수 없어 좁은 쪽으로)
    max_area_m2: float | None = None


# ── 공통 ─────────────────────────────────────────────────────────────
_STEP = 10_000


def solve_max_price(
    savings: int, price_cap: int, loan_at: Callable[[int], tuple[int, str]]
) -> tuple[int, int, str]:
    """가능한 가장 비싼 집값(1만 원 단위), 그때 대출, 대출을 정한 한도. loan_at(P) = (빌릴 수 있는 최대, 이유)."""

    def feasible(p: int) -> bool:
        return p - savings <= loan_at(p)[0]

    if feasible(price_cap):
        price = price_cap
        why = "price"
    else:
        lo = min(savings, price_cap) // _STEP * _STEP  # 대출이 필요 없는 집값은 늘 가능
        hi = price_cap
        while hi - lo > _STEP:
            mid = (lo + hi) // 2 // _STEP * _STEP
            if mid <= lo:
                break
            if feasible(mid):
                lo = mid
            else:
                hi = mid
        price = lo
        why = loan_at(price)[1]
    loan = max(price - savings, 0)
    return price, loan, "none" if loan == 0 else why


def _refs(rules: dict[str, Any], keys: list[str]) -> list[RuleRef]:
    src = rules["sources"]
    return [RuleRef(title=src[k]["title"], url=src[k]["url"]) for k in dict.fromkeys(keys)]


def _won(n: int) -> str:
    eok, man = divmod(n // 10_000, 10_000)
    if eok and man:
        return f"{eok}억 {man:,}만원"
    return f"{eok}억원" if eok else f"{man:,}만원"


def _room_amount(rd: dict[str, Any], region_code: str, area: Area) -> tuple[int, bool]:
    """지역의 최우선변제 소액임차보증금(방 1개). 두 번째 값 = 수도권(서울 밖)이라 가장 큰 금액을 썼는지."""
    a = rd["amounts"]
    if any(region_code.startswith(p) for p in rd["seoul_prefixes"]):
        return int(a["seoul"]), False
    if area is not Area.LOCAL:
        # 법령에 이름이 적힌 수도권 도시(평택·안산·파주·이천·광주)는 광역시 등 금액
        if any(region_code.startswith(p) for p in rd["capital_metro_prefixes"]):
            return int(a["metro"]), False
        # 그 밖의 서울 밖 수도권: 과밀억제권역 목록 대조 전이라 가장 큰 금액(보수적)
        return int(a[rd["capital_non_seoul"]]), True
    if any(region_code.startswith(p) for p in rd["sejong_prefixes"]):
        return int(a["overcrowded"]), False
    if any(region_code.startswith(p) for p in rd["metro_county_prefixes"]):  # 광역시의 군
        return int(a["other"]), False
    if any(region_code.startswith(p) for p in rd["metro_prefixes"]):
        return int(a["metro"]), False
    return int(a["other"]), False


def _deduction_fn(
    rd: dict[str, Any], room: int, applies: Callable[[int], bool]
) -> Callable[[int], int]:
    """집값 → 방공제 금액: min(방 1개 × 지역 금액, 집값 × 1/2). applies(집값)가 거짓이면 0."""
    rooms = int(rd["rooms_apartment_or_rowhouse"])
    ratio = float(rd["price_ratio_max"])

    def deduction(price: int) -> int:
        if not applies(price):
            return 0
        return min(rooms * room, int(price * ratio))

    return deduction


def _didimdol_deduction_rule(
    rd: dict[str, Any], key: str, s: Situation, area: Area, income: int
) -> tuple[Callable[[int], bool], int]:
    """디딤돌 방공제를 빼는가(집값별)와 보증 집값 상한.
    HF 구입자금보증에 가입하면 빼지 않는다(업무처리기준 제6장 4, 상품 FAQ, 2026-11-28 원문 확인). 빼는 경우:
    - 수도권 아파트 의무 대상 상품(2024.12.2~, 신생아 특례·청년 주택드림·전세사기 전용은 대상 아님)인데
      부부합산 연소득 4천만원 이하가 3억원 이하 집을 사는 경우가 아닐 때(아파트인지 모르면 아파트로, 보수적)
    - 집값이 보증 상한을 넘을 때: 일반 3억원·생애최초 6억원·전세사기피해자 5억원(생애최초 여부를 모르면 일반)"""
    caps = rd["guarantee_price_max"]
    if key in caps:
        cap = int(caps[key])
    else:
        cap = int(caps["first_home"] if s.first_home else caps["default"])
    mandated = (
        key in rd["didimdol_capital_apartment_products"]
        and area is not Area.LOCAL
        and s.house_type in (None, HouseType.APARTMENT)
    )
    low_income = income <= int(rd["didimdol_exempt_income_max"])
    exempt_price = int(rd["didimdol_exempt_price_max"])

    def applies(price: int) -> bool:
        return (mandated and not (low_income and price <= exempt_price)) or price > cap

    return applies, cap


def _loan_fn(
    ltv: float, limit: int, dti_limit: int, deduction: Callable[[int], int]
) -> Callable[[int], tuple[int, str]]:
    """집값 → (빌릴 수 있는 최대, 그것을 정한 한도): min(집값×LTV - 방공제, 상품 한도, DTI 한도)."""

    def loan_at(price: int) -> tuple[int, str]:
        options = [
            (max(int(price * ltv) - deduction(price), 0), "ltv"),
            (limit, "limit"),
            (dti_limit, "dti"),
        ]
        return min(options, key=lambda o: o[0])

    return loan_at


def _dti_principal(income: int, dti: float, other_monthly: int, rate: float, years: int) -> int:
    room = income * dti - other_monthly * 12
    return max(int(principal_for_payment(room / 12, rate, years)), 0)


# ── 디딤돌 계열 ───────────────────────────────────────────────────────
def _when(when: str, s: Situation) -> bool:
    return {
        "default": True,
        "first_home": s.first_home is not False,
        "two_plus_children": s.children >= 2,
        "newlywed": s.newlywed,
        "newlywed_first_home": s.newlywed and s.first_home is not False,
        "newborn": s.newborn,
        "youth_dream": s.youth_dream,
        "fraud_victim": s.fraud_victim,
    }[when]


def _table_rate(rows: list[dict[str, Any]], income: int, years: int) -> tuple[float, bool]:
    """소득 구간 금리. 두 번째 값 = 표의 가장 높은 구간을 넘음(신혼 1인 소득 특례 → 최고금리를 씀)."""
    for row in rows:
        if income <= int(row["income_max"]):
            return float(row["rates"][str(years)]), False
    return float(rows[-1]["rates"][str(years)]), True


def _didimdol_preference(fam: dict[str, Any], s: Situation, income: int, kind: str) -> float:
    """우대금리. kind "didimdol": ①~⑥(한부모·장애인·다문화·신혼·생애최초·자녀 수)은 서로 겹치지 않아 가장 큰 하나,
    kind "children": 자녀 수 우대만(신혼부부전용). 상한 0.5%p(다자녀 0.7%p).
    청약저축 등 추가 우대는 묻지 않으므로 넣지 않는다(답에 안내)."""
    p = fam["preference"]
    cap = float(p["cap_multi_child"] if s.children >= 3 else p["cap"])
    child = float(p["children"][str(min(s.children, 3))]) if s.children > 0 else 0.0
    if kind == "children":
        return min(child, cap)
    items = []
    if s.single_parent and income <= int(p["single_parent_income_max"]):
        items.append(float(p["single_parent"]))
    if s.disabled:
        items.append(float(p["disabled"]))
    if s.multicultural:
        items.append(float(p["multicultural"]))
    if s.newlywed:
        items.append(float(p["newlywed"]))
    if s.first_home:
        items.append(float(p["first_home"]))
    if s.children > 0:
        items.append(child)
    return min(max(items, default=0.0), cap)


def _didimdol(inp: LoanInput, s: Situation, rules: dict[str, Any], on: date) -> list[PolicyResult]:
    fam = rules["policy_loans"]["didimdol"]
    rd = rules["policy_loans"]["room_deduction"]
    if on < date.fromisoformat(fam["from"]):
        return []
    area, _ = classify_area(rules, inp.region_code, on)
    income = inp.annual_income
    years = inp.years if inp.years in fam["terms"] else max(fam["terms"])
    out: list[PolicyResult] = []
    for prod in fam["products"]:
        if not _when(prod["when"], s):
            continue
        name, key = prod["name"], prod["key"]
        src_keys = [fam["source"], prod.get("source", fam["source"])]
        no: list[str] = []
        check: list[str] = []
        notes: list[str] = []
        if prod["when"] in ("first_home", "newlywed_first_home") and s.first_home is None:
            check.append("생애최초(세대원 모두 집을 가진 적 없음)인지")

        # 집·세대 요건(디딤돌 공통)
        if s.home is not HomeStatus.NO_HOME:
            no.append("세대원 모두 집이 없어야 합니다")
        if s.household_head is False:
            no.append("세대주만 받을 수 있습니다")
        elif s.household_head is None:
            check.append("세대주인지")
        if s.under30_single_head:
            no.append("만 30세 미만 단독세대주는 받을 수 없습니다")
        elif s.under30_single_head is None:
            check.append("만 30세 미만 단독세대주가 아닌지")
        if s.net_assets_ok is False:
            no.append(f"부부합산 순자산이 {_won(int(fam['net_assets_max']))} 이하여야 합니다")
        elif s.net_assets_ok is None:
            check.append(f"부부합산 순자산이 {_won(int(fam['net_assets_max']))} 이하인지")
        src_keys.append(fam["net_assets_source"])
        if s.area_m2 is None:
            # 면적은 사람의 자격이 아니라 살 집의 조건: 그 크기 이하 집일 때의 최대 집값으로 보고 알린다(2026-11-27)
            notes.append(
                f"전용면적 {fam['area_max_m2']}㎡ 이하 집만 됩니다(수도권 밖 읍·면은 {fam['area_max_m2_rural']}㎡)."
            )
        elif s.area_m2 > float(fam["area_max_m2_rural"]) or (
            s.area_m2 > float(fam["area_max_m2"]) and area is not Area.LOCAL
        ):
            no.append(f"전용면적 {fam['area_max_m2']}㎡ 이하만 됩니다")
        elif s.area_m2 > float(fam["area_max_m2"]):
            check.append(f"수도권 밖 읍·면이면 {fam['area_max_m2_rural']}㎡까지 됩니다")

        # 소득
        single_special = False
        dti_income = income
        income_max = int(prod["income_max"])
        if key == "youth_dream" and s.newlywed:
            income_max = int(prod["newlywed_income_max"])
        if key == "newborn":
            if s.dual_income:
                both_known = s.applicant_income is not None and s.spouse_income is not None
                if income > int(prod["dual_income_max"]):
                    no.append(
                        f"맞벌이 부부합산 소득이 {_won(int(prod['dual_income_max']))} 이하여야 합니다"
                    )
                elif not both_known:
                    check.append(f"부부 각자 소득이 {_won(int(prod['each_income_max']))} 이하인지")
                elif max(s.applicant_income or 0, s.spouse_income or 0) > int(
                    prod["each_income_max"]
                ):
                    no.append(
                        f"맞벌이면 부부 각자 소득이 {_won(int(prod['each_income_max']))} 이하여야 합니다"
                    )
            elif income > income_max:
                if s.dual_income is None and income <= int(prod["dual_income_max"]):
                    check.append(
                        f"맞벌이인지(맞벌이면 부부합산 {_won(int(prod['dual_income_max']))}까지)"
                    )
                else:
                    no.append(f"부부합산 소득이 {_won(income_max)} 이하여야 합니다")
        elif income > income_max:
            single_max = prod.get("single_income_max")
            if s.newlywed and single_max is not None:
                if s.applicant_income is None:
                    check.append(
                        f"신청인 본인 소득이 {_won(int(single_max))} 이하인지(신혼 1인 소득 특례)"
                    )
                elif s.applicant_income <= int(single_max):
                    single_special = True
                    dti_income = s.applicant_income
                    src_keys.append(fam["single_income_source"])
                    notes.append(
                        "신혼 1인 소득 특례: 금리 0.3%p 가산, DTI는 신청인 소득으로만 봅니다."
                    )
                else:
                    no.append(
                        f"부부합산 {_won(income_max)} 또는 신청인 본인 {_won(int(single_max))} 이하여야 합니다"
                    )
            else:
                no.append(f"부부합산 소득이 {_won(income_max)} 이하여야 합니다")

        if no:
            out.append(
                PolicyResult(key, name, "didimdol", Status.NO, no, sources=_refs(rules, src_keys))
            )
            continue

        # 한도·LTV·DTI·금리
        limit = int(
            prod["newlywed_limit"] if key == "youth_dream" and s.newlywed else prod["limit"]
        )
        if "ltv_capital_or_regulated" in prod:
            ltv = float(prod["ltv_capital_or_regulated"] if area is not Area.LOCAL else prod["ltv"])
        elif s.first_home and "first_home_ltv" in prod:
            ltv = float(
                prod["first_home_ltv_capital_or_regulated"]
                if area is not Area.LOCAL
                else prod["first_home_ltv"]
            )
        else:
            ltv = float(prod["ltv"])
        dti = float(prod.get("dti", fam["dti"]))
        base_rate, over_top = _table_rate(fam["rate_tables"][prod["rate_table"]], income, years)
        rate = base_rate
        if single_special or over_top:
            rate += float(fam["single_income_rate_add"])
        if prod.get("preference"):
            rate -= _didimdol_preference(fam, s, income, str(prod["preference"]))
        if "rate_floor" in prod:
            rate = max(rate, float(prod["rate_floor"]))
        # DTI는 금리 방식에 따른 가산(최대 0.3%p)까지 더한 금리로(어느 방식이 기준인지 원문에 없음, 보수적)
        dti_rate = rate + float(fam["rate_method_add_max"])
        dti_limit = _dti_principal(dti_income, dti, inp.other_monthly_payment, dti_rate, years)

        # 방공제(보증에 가입하면 빼지 않음): 수도권 아파트 의무 대상이거나 보증 집값 상한을 넘으면
        applies, cap = _didimdol_deduction_rule(rd, key, s, area, income)
        room, widest = _room_amount(rd, inp.region_code, area)
        deduction = _deduction_fn(rd, room, applies)
        loan_at = _loan_fn(ltv, limit, dti_limit, deduction)
        max_price, loan, why = solve_max_price(inp.savings, int(prod["price_max"]), loan_at)
        faq = rd["guarantee_faq"]
        src_keys += [rd["standard_source"], rd["guarantee_source"], faq.get(key, faq["default"])]
        if deduction(max_price) > 0:
            src_keys += [rd["source"], rd["policy_source"], rd["didimdol_capital_apartment_source"]]
            if max_price > cap:
                notes.append(
                    f"방공제: 집값이 보증 상한 {_won(cap)}을 넘어 {_won(deduction(max_price))}을 대출에서 뺐습니다."
                )
                notes.append(rd["notes"]["over_guarantee"])
                if key not in rd["didimdol_capital_apartment_products"]:
                    notes.append(rd["notes"]["not_mandated"])
            else:
                notes.append(
                    f"방공제: 수도권 아파트라 {_won(deduction(max_price))}을 대출에서 뺐습니다."
                )
            if widest:
                notes.append(rd["notes"]["capital_non_seoul"])
        else:
            notes.append(rd["notes"]["guarantee"])
        if inp.years != years:
            notes.append(
                f"디딤돌 만기는 최대 {max(fam['terms'])}년이라 {years}년으로 계산했습니다."
            )
        notes.append(
            "금리는 고르는 금리 방식에 따라 0.1~0.3%p 더해질 수 있어, 한도는 가장 높은 경우로 계산했습니다."
        )
        if prod.get("note"):
            notes.append(prod["note"])
        notes.append(
            "대출 뒤 1개월 안에 전입해 2년 이상 살아야 하고, 다른 집 주택담보대출을 쓰고 있으면 받을 수 없습니다."
        )
        if inp.other_monthly_payment:
            notes.append(
                "다른 대출은 원리금 전체로 계산했습니다(실제 DTI는 이자만 보므로 더 받을 수도 있음)."
            )
        out.append(
            PolicyResult(
                key,
                name,
                "didimdol",
                Status.CHECK if check else Status.OK,
                check,
                max_price=max_price,
                loan=loan,
                binding=why,
                ltv_rate=ltv,
                limit=limit,
                rate=round(rate, 6),
                years=years,
                monthly_payment=int(round(monthly_payment(loan, rate, years))) if loan else 0,
                notes=notes,
                sources=_refs(rules, src_keys),
                max_area_m2=float(fam["area_max_m2"]),
            )
        )
    return out


# ── 보금자리론 ────────────────────────────────────────────────────────
def _bogeumjari_preference(b: dict[str, Any], s: Situation, income: int) -> float:
    """우대금리 합산(상한 1.0%p): 신혼 0.3·신생아 0.2(둘은 겹치지 않음), 2자녀 0.5·3자녀 이상 0.7,
    사회적 배려층(한부모·장애인·다문화) 각 0.7(최대 2개), 전세사기피해자 1.0."""
    p = b["preference"]
    total = 0.0
    if income <= int(p["income_max"]):
        life = []
        if s.newlywed:
            life.append(float(p["newlywed"]))
        if s.newborn:
            life.append(float(p["newborn"]))
        total += max(life, default=0.0)
        social = sum([s.single_parent, s.disabled, s.multicultural])
        total += min(social, int(p["social_max_items"])) * float(p["social_each"])
    if income <= int(p["children_income_max"]):
        if s.children >= 3:
            total += float(p["three_plus_children"])
        elif s.children == 2:
            total += float(p["two_children"])
    if s.fraud_victim:
        total += float(p["fraud_victim"])
    return min(total, float(p["cap"]))


def _bogeumjari(
    inp: LoanInput, s: Situation, rules: dict[str, Any], on: date
) -> list[PolicyResult]:
    b = rules["policy_loans"]["bogeumjari"]
    rd = rules["policy_loans"]["room_deduction"]
    if on < date.fromisoformat(b["from"]):
        return []
    area, _ = classify_area(rules, inp.region_code, on)
    income = inp.annual_income
    src_keys = [b["source"], b["standard_source"], b["faq_source"], b["rate_source"]]
    name = "보금자리론"
    no: list[str] = []
    check: list[str] = []
    notes: list[str] = []

    if s.home in (HomeStatus.ONE_HOME, HomeStatus.MULTI):
        no.append("집이 없거나, 1주택이면 기존 집을 3년 안에 파는 조건이어야 합니다")
    if s.house_type is HouseType.OFFICETEL and not s.fraud_victim:
        no.append("오피스텔은 받을 수 없습니다")
    income_limit: int | None = None
    if not s.fraud_victim:
        inc = b["income"]
        income_limit = int(inc["base"])
        if s.newlywed:
            income_limit = max(income_limit, int(inc["newlywed"]))
        if s.children >= 2:
            income_limit = max(income_limit, int(inc["two_plus_children"]))
        elif s.children == 1:
            income_limit = max(income_limit, int(inc["one_child"]))
    single_special = False
    dti_income = income
    if income_limit is not None and income > income_limit:
        single_max = int(b["income"]["single_income_newlywed"])
        if s.newlywed and s.applicant_income is None:
            check.append(f"신청인 본인 소득이 {_won(single_max)} 이하인지(신혼 1인 소득 특례)")
        elif s.newlywed and (s.applicant_income or 0) <= single_max:
            single_special = True
            dti_income = s.applicant_income or 0
            notes.append(
                "신혼 1인 소득 특례: DTI는 신청인 소득으로만 보고, 우대금리·실수요자 완화는 받지 못합니다."
            )
        else:
            no.append(f"부부합산 소득이 {_won(income_limit)} 이하여야 합니다")
    if no:
        return [
            PolicyResult(
                "bogeumjari", name, "bogeumjari", Status.NO, no, sources=_refs(rules, src_keys)
            )
        ]

    first_home = s.first_home is True and s.home is HomeStatus.NO_HOME
    limits = b["limits"]
    limit = int(limits["general"])
    if s.children >= 2:
        limit = max(limit, int(limits["multi_child"]))
    if s.fraud_victim:
        limit = max(limit, int(limits["fraud_victim"]))
    if first_home:
        limit = max(limit, int(limits["first_home"]))
    price_cap = int(b["fraud_victim_price_max"] if s.fraud_victim else b["price_max"])
    real_demand = (
        s.home is HomeStatus.NO_HOME
        and not single_special
        and income <= int(b["real_demand"]["income_max"])
    )
    exempt = real_demand or first_home or s.fraud_victim  # 규제지역 LTV·DTI 차감 없음
    regulated = area is Area.REGULATED
    lt = b["ltv"]
    apartment = s.house_type is HouseType.APARTMENT
    if first_home:
        ltv = float(
            lt["first_home_capital_or_regulated"] if area is not Area.LOCAL else lt["first_home"]
        )
    elif regulated and not exempt:
        ltv = float(lt["regulated_apartment"] if apartment else lt["regulated_other"])
    else:
        ltv = float(lt["apartment"] if apartment else lt["other"])
    if s.house_type is None:
        notes.append(
            "주택 유형을 몰라 아파트가 아닌 집으로 계산했습니다(LTV가 낮고 방공제가 있음). 아파트면 한도가 더 큽니다."
        )
    dti = float(b["dti_regulated"] if regulated and not exempt else b["dti"])
    if s.fraud_victim:  # 제14장: 특례구입자금보증 이용 시 주택 유형과 관계없이 LTV 80%(규제지역 차감 없음), DTI 100%
        ltv = max(ltv, float(b["fraud_victim_ltv"]))
        dti = float(b["fraud_victim_dti"])

    years = inp.years if inp.years in b["terms"] else 30
    if inp.years > 30:
        years = 30
        notes.append(
            "40·50년 만기는 나이 조건(만 40세·35세 미만, 신혼은 50세·40세 미만)이 있어 30년으로 계산했습니다."
        )
    rate = float(b["rates"][str(years)])
    if regulated and not s.fraud_victim:
        rate += float(b["regulated_rate_add"])
    if not single_special:
        rate -= _bogeumjari_preference(b, s, income)
    dti_limit = _dti_principal(dti_income, dti, inp.other_monthly_payment, rate, years)

    # 방공제: 아파트는 빼지 않고, 연립·다세대는 방 1개. 단독·다가구는 방 수를 몰라 확인 필요
    room, widest = _room_amount(rd, inp.region_code, area)
    # 유형을 모르면 LTV와 같이 아파트가 아닌 집으로 본다(보수적)
    # 전세사기피해자는 지역별 소액보증금까지 특례구입자금보증으로 메워 공제하지 않는다(제14장 7 2)(2))
    deduct = not s.fraud_victim and s.house_type in (None, HouseType.ROWHOUSE, HouseType.DETACHED)
    if s.house_type is HouseType.DETACHED:
        check.append("임대차 없는 방 수(단독·다가구는 방마다 소액임차보증금을 뺍니다)")

    deduction = _deduction_fn(rd, room, lambda _price: deduct)
    loan_at = _loan_fn(ltv, limit, dti_limit, deduction)
    max_price, loan, why = solve_max_price(inp.savings, price_cap, loan_at)
    if deduction(max_price) > 0:
        src_keys += [rd["source"]]
        notes.append(
            f"방공제: 아파트가 아닌 집이라 {_won(deduction(max_price))}을 대출에서 뺐습니다."
        )
        if widest:
            notes.append(rd["notes"]["capital_non_seoul"])
    if area is not Area.LOCAL:
        notes.append("수도권·규제지역은 대출 뒤 6개월 안에 전입해야 합니다.")
    if inp.other_monthly_payment:
        notes.append(
            "다른 대출은 원리금 전체로 계산했습니다(실제 DTI는 이자만 보므로 더 받을 수도 있음)."
        )
    return [
        PolicyResult(
            "bogeumjari",
            name,
            "bogeumjari",
            Status.CHECK if check else Status.OK,
            check,
            max_price=max_price,
            loan=loan,
            binding=why,
            ltv_rate=ltv,
            limit=limit,
            rate=round(rate, 6),
            years=years,
            monthly_payment=int(round(monthly_payment(loan, rate, years))) if loan else 0,
            notes=notes,
            sources=_refs(rules, src_keys),
        )
    ]


def evaluate(inp: LoanInput, s: Situation, rules: dict[str, Any], on: date) -> list[PolicyResult]:
    """상황에 맞는 정책대출 결과 전부. 가능한 것(ok·check)을 최대 집값 큰 순으로, 안 되는 것(no)은 뒤에."""
    results = _didimdol(inp, s, rules, on) + _bogeumjari(inp, s, rules, on)
    return sorted(results, key=lambda r: (r.status is Status.NO, -(r.max_price or 0)))
