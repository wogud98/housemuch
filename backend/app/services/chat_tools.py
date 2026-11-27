"""상담 챗봇이 쓰는 도구(T-007, ADR-0004). 대화 흐름(app.ai)에는 이 함수들을 넘겨준다(계층: services → ai).

- loan_calc: 지역 이름을 법정동 코드로 바꾸고 대출 계산기(services.loan.estimate)를 실행해 영수증을 남긴다.
- attest_receipt: 영수증 입력으로 계산을 다시 돌려 지문이 같은지 확인한다(LLM이 결과를 바꿔 쓰지 않았는지).
"""

from dataclasses import dataclass
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.chat_graph import RegionNotFoundError
from app.domain.attest import Receipt, make_receipt
from app.domain.loan_calc import Buyer
from app.schemas.chat import LoanCalcArgs
from app.schemas.loan import LoanEstimateRequest
from app.services.loan import estimate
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
    return ResolvedRegion(region.code, full)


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
    return {k: data[k] for k in _OUTPUT_KEYS}, r.rules_version


async def loan_calc(session: AsyncSession, args: LoanCalcArgs) -> Receipt:
    region = await resolve_region(session, args.region_name)
    inputs = {
        **args.model_dump(mode="json"),
        "region_code": region.code,
        "region_full_name": region.full_name,
    }
    outputs, version = await _run(inputs)
    return make_receipt(TOOL_LOAN_CALC, inputs, outputs, version)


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
