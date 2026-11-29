"""상담 챗봇이 쓰는 도구(T-007, ADR-0004). 대화 흐름(app.ai)에는 이 함수들을 넘겨준다(계층: services → ai).

- loan_calc: 지역 이름을 법정동 코드로 바꾸고 대출 계산기(services.loan.estimate)를 실행해 영수증을 남긴다.
  입력창의 내 정보가 있으면 정책대출 비교(services.loan.options)의 가장 유리한 정책대출 요약도 영수증에 담는다.
- attest_receipt: 영수증 입력으로 계산을 다시 돌려 지문이 같은지 확인한다(LLM이 결과를 바꿔 쓰지 않았는지).
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.chat_graph import CalcRefusedError, RegionNotFoundError
from app.core.clock import KST
from app.domain.attest import Receipt, make_receipt
from app.domain.loan_calc import Area, Buyer, classify_area, split_by_regulation
from app.domain.policy_loans import HomeStatus
from app.repositories.regions import dong_codes_under
from app.schemas.chat import LoanCalcArgs
from app.schemas.loan import (
    LoanEstimateRequest,
    LoanOptionsRequest,
    LoanOptionsResponse,
    SituationIn,
)
from app.services.loan import estimate, load_rules, options
from app.services.search import search

TOOL_LOAN_CALC = "loan_calc"
_OUTPUT_KEYS = (
    "max_price", "loan", "binding", "area", "area_name", "ltv_rate", "loan_cap", "dsr_limit",
    "dsr_ratio", "stress_rate", "dsr_rate", "monthly_payment", "rate", "product", "years", "as_of",
)  # fmt: skip


class RegionNotResolvedError(RegionNotFoundError):
    """대화 흐름(app.ai)이 잡아서 "다시 알려 달라"고 되묻는다(이미 받은 다른 값은 유지)."""


@dataclass(frozen=True)
class ResolvedRegion:
    code: str
    full_name: str
    name: str = ""  # 가장 아래 이름(예: "용인시")


@dataclass(frozen=True)
class CalcTarget:
    """계산 한 번의 대상: 규제 판정에 쓸 지역 코드와 답변·화면에 보일 이름.

    scope: 규제지역과 그 밖이 섞인 넓은 지역을 나눠 계산할 때 "regulated"·"unregulated"(아니면 None)."""

    code: str
    label: str
    scope: str | None = None


# 나눈 계산의 규제지역 이름은 이만큼까지 적고 나머지는 "등 N곳"
_NAMES_SHOWN = 3


def _area_label(region: ResolvedRegion, names: list[str]) -> str:
    # "용인시 수지구" → 용인시 안에서는 "수지구"
    short = [n.removeprefix(f"{region.name} ") if region.name else n for n in names]
    shown = "·".join(short[:_NAMES_SHOWN])
    more = f" 등 {len(short)}곳" if len(short) > _NAMES_SHOWN else ""
    return f"{region.full_name} 규제지역({shown}{more})"


async def calc_targets(session: AsyncSession, region: ResolvedRegion) -> list[CalcTarget]:
    """넓은 지역(시·도, 구가 있는 시)은 안의 동을 규제지역 여부로 나눠 계산 대상을 정한다(사용자 결정 2026-11-28).

    - 모두 규제지역(예: 성남시 — 구 셋이 모두 규제지역인데 시 코드는 목록에 없음): 규제지역 동 코드로 한 번
    - 섞여 있음(예: 경기도, 용인시): 규제지역 쪽과 그 밖 쪽 두 번
    - 그 밖: 지역 코드 그대로 한 번
    """
    whole = CalcTarget(region.code, region.full_name)
    if not region.code.endswith("00000"):  # 읍·면·동은 나눌 것이 없다
        return [whole]
    on = datetime.now(KST).date()
    rules = load_rules()
    split = split_by_regulation(rules, await dong_codes_under(session, region.full_name), on)
    if not split.regulated:
        return [whole]
    own_regulated = classify_area(rules, region.code, on)[0] is Area.REGULATED
    if not split.unregulated:
        return [whole if own_regulated else CalcTarget(split.regulated[0], region.full_name)]
    return [
        CalcTarget(split.regulated[0], _area_label(region, split.names), "regulated"),
        CalcTarget(
            split.unregulated[0] if own_regulated else region.code,
            f"{region.full_name}(규제지역 제외)",
            "unregulated",
        ),
    ]


async def resolve_region(session: AsyncSession, name: str) -> ResolvedRegion:
    """지역 이름 → 가장 잘 맞는 시도·시군구·읍면동(지도 검색과 같은 순위).

    "경기도 구리"처럼 여러 단어면 마지막 단어("구리" → 구리시)로 찾고 앞 단어가 상위 지역에 들어 있는지 본다.
    전체 글로 먼저 찾으면 "경기도 구리시 갈매동"처럼 전체 이름에 걸리는 동이 먼저 나와서 순서를 이렇게 둔다.
    """
    tokens = name.split()
    region = None
    if len(tokens) > 1:
        res = await search(session, tokens[-1], limit=8)
        region = next(
            (
                i
                for i in res.items
                if i.kind == "region" and all(t in f"{i.subtitle} {i.name}" for t in tokens[:-1])
            ),
            None,
        )
    if region is None:
        res = await search(session, name, limit=3)
        region = next((i for i in res.items if i.kind == "region"), None)
    if region is None and len(tokens) > 1:
        # 앞 낱말이 틀려도(LLM이 '경긵도 구리시'처럼 글자를 잘못 낸 경우, 2026-11-25 평가 B2a) 마지막 낱말과
        # 이름이 똑같은 지역이 하나뿐이면 그 지역으로 본다. 여럿이면(예: 중구) 추측하지 않고 다시 묻는다
        res = await search(session, tokens[-1], limit=8)
        same = [i for i in res.items if i.kind == "region" and i.name == tokens[-1]]
        if len(same) == 1:
            region = same[0]
    if region is None and len(name) > 2 and name.endswith("로"):
        # "구리로"처럼 조사 "로"가 붙은 채 온 이름: 뗀 이름으로 한 번 더(종로·구로는 위에서 이미 찾힘)
        return await resolve_region(session, name[:-1])
    if region is None:
        raise RegionNotResolvedError(name)
    full = f"{region.subtitle} {region.name}".strip()
    return ResolvedRegion(region.code, full, region.name)


def _options_request(inputs: dict[str, Any]) -> LoanOptionsRequest | None:
    """영수증 입력 → 정책대출 비교 요청. 입력창의 내 정보가 없으면 None(정책대출은 상황 없이 판단하지 않음)."""
    if inputs.get("situation") is None:
        return None
    return LoanOptionsRequest(
        region_code=inputs["region_code"],
        savings=inputs["savings"],
        annual_income=inputs["annual_income"],
        other_monthly_payment=inputs["other_monthly_payment"],
        rate=inputs["rate"],
        product=inputs["product"],
        years=inputs["years"],
        situation=SituationIn.model_validate(inputs["situation"]),
    )


def _policy_summary(o: LoanOptionsResponse) -> dict[str, Any]:
    """답변 쓰기에 넘길 정책대출 요약: 가능한(ok) 것 중 가장 유리한 하나. 은행이 더 크거나 없으면 이름 null.
    확인 필요·안 됨의 자세한 조건은 화면 비교 카드가 보여 준다(LLM에 넘기지 않아 금액이 섞이지 않게)."""
    best = next((p for p in o.policy if p.key == o.best), None)
    area = best.max_area_m2 if best else None
    return {
        "policy_best": best.name if best else None,
        "policy_max_price": best.max_price if best else None,
        "policy_loan": best.loan if best else None,
        "policy_rate": best.rate if best else None,
        # 85.0 → 85(글에 "85.0㎡"로 쓰지 않게)
        "policy_area_m2": int(area) if area is not None and area.is_integer() else area,
        "policy_check": [p.name for p in o.policy if p.status == "check"],
    }


async def options_for(receipt: Receipt) -> LoanOptionsResponse | None:
    """화면 비교 카드: 영수증과 같은 입력으로 계산(결정적이라 영수증 요약과 같다)."""
    req = _options_request(receipt.inputs)
    return await options(req) if req is not None else None


async def _run(inputs: dict[str, Any]) -> tuple[dict[str, Any], str]:
    req = LoanEstimateRequest(
        region_code=inputs["region_code"],
        savings=inputs["savings"],
        annual_income=inputs["annual_income"],
        other_monthly_payment=inputs["other_monthly_payment"],
        buyer=Buyer.FIRST_HOME if inputs["first_home"] else Buyer.NO_HOME,
        no_home_household_head=inputs.get("no_home_household_head", False),
        rate=inputs["rate"],
        product=inputs["product"],
        years=inputs["years"],
    )
    r = await estimate(req)
    data = r.model_dump(mode="json")
    out = {k: data[k] for k in _OUTPUT_KEYS}
    if (oreq := _options_request(inputs)) is not None:
        out |= _policy_summary(await options(oreq))
    return out, r.rules_version


async def loan_calc_all(session: AsyncSession, args: LoanCalcArgs) -> list[Receipt]:
    """지역 하나의 계산 영수증들. 규제지역과 그 밖이 섞인 넓은 지역이면 두 장(calc_targets)."""
    region = await resolve_region(session, args.region_name)
    if args.situation is not None and args.situation.home in (
        HomeStatus.ONE_HOME,
        HomeStatus.MULTI,
    ):
        # 집을 유지한 채 추가로 사는 경우: 계산기가 다루지 않는다. 정책대출이 안 되는 이유도 계산 규칙에서 그대로
        o = await options(
            LoanOptionsRequest(
                region_code=region.code,
                savings=args.savings,
                annual_income=args.annual_income,
                other_monthly_payment=args.other_monthly_payment,
                situation=args.situation,
            )
        )
        reasons = list(dict.fromkeys(r for p in o.policy for r in p.reasons))
        lines = [o.bank_note or "", *(f"정책대출: {r}" for r in reasons)]
        raise CalcRefusedError("\n".join(x for x in lines if x))
    receipts = []
    for target in await calc_targets(session, region):
        inputs = {
            **args.model_dump(mode="json"),
            "region_code": target.code,
            "region_full_name": target.label,
            **({"region_scope": target.scope} if target.scope else {}),
        }
        outputs, version = await _run(inputs)
        receipts.append(make_receipt(TOOL_LOAN_CALC, inputs, outputs, version))
    return receipts


async def loan_calc(session: AsyncSession, args: LoanCalcArgs) -> Receipt:
    """첫 영수증(섞인 지역이면 규제지역 쪽). 상담은 모든 영수증을 쓰는 loan_calc_all을 쓴다."""
    return (await loan_calc_all(session, args))[0]


async def attest_receipt(receipt: Receipt) -> bool:
    """같은 입력으로 다시 계산해 지문이 같으면 승인된 계산이 실제로 실행된 것이다."""
    if receipt.tool != TOOL_LOAN_CALC:
        return False
    # 1) 영수증에 적힌 결과가 지문과 맞는가(결과를 바꿔 썼으면 여기서 걸린다)
    written = make_receipt(receipt.tool, receipt.inputs, receipt.outputs, receipt.rules_version)
    if written.digest != receipt.digest:
        return False
    # 2) 같은 입력으로 다시 계산해도 같은 결과인가(계산이 실제로, 승인된 규칙으로 실행됐는가)
    outputs, version = await _run(receipt.inputs)
    return make_receipt(receipt.tool, receipt.inputs, outputs, version).digest == receipt.digest
