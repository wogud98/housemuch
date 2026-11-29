"""넓은 지역을 규제지역과 그 밖으로 나눠 계산(사용자 결정 2026-11-28: 일부만 규제지역이면 두 값을 보여 줌)."""

from datetime import date

from app.ai.chat_graph import (
    SPLIT_NOTICE,
    Category,
    ChatDeps,
    Classification,
    Evidence,
    WriteRequest,
    run_chat,
)
from app.domain.attest import Receipt, make_receipt
from app.domain.loan_calc import split_by_regulation
from app.schemas.chat import LoanCalcArgs

RULES = {
    "areas": {
        "regulated": [
            {"prefix": "41290", "name": "과천시", "from": "2025-10-16"},
            {"prefix": "41465", "name": "용인시 수지구", "from": "2025-10-16"},
            {"prefix": "41463", "name": "용인시 기흥구", "from": "2026-07-01"},
        ],
        "capital_code_prefixes": ["11", "28", "41"],
    }
}


def test_split_lists_regulated_dongs_and_names_in_rule_order() -> None:
    s = split_by_regulation(
        RULES, ["4146310100", "4146110100", "4146510100", "4129010100"], date(2026, 11, 29)
    )
    assert s.regulated == ["4146310100", "4146510100", "4129010100"]
    assert s.unregulated == ["4146110100"]
    assert s.names == ["과천시", "용인시 수지구", "용인시 기흥구"]


def test_split_respects_designation_dates() -> None:
    # 기흥구는 2026-07-01부터 규제지역
    s = split_by_regulation(RULES, ["4146310100"], date(2026, 6, 30))
    assert s.regulated == [] and s.unregulated == ["4146310100"]


OUT = {
    "max_price": 250_000_000, "loan": 100_000_000, "binding": "ltv", "area": "regulated", "area_name": "과천시",
    "ltv_rate": 0.4, "loan_cap": 600_000_000, "dsr_limit": 351_000_000, "dsr_ratio": 0.4, "stress_rate": 0.03,
    "dsr_rate": 0.0788, "monthly_payment": 529_000, "rate": 0.0488, "product": "variable", "years": 30, "as_of": "2026-11-29",
}  # fmt: skip


async def test_graph_keeps_every_receipt_of_a_split_region_and_tells_why() -> None:
    seen: list[WriteRequest] = []

    async def classify(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        return Classification(
            category=Category.LOAN,
            region_name="경기",
            savings=150_000_000,
            annual_income=80_000_000,
            first_home=False,
        )

    async def calc(args: LoanCalcArgs) -> list[Receipt]:
        base = args.model_dump()
        return [
            make_receipt(
                "loan_calc",
                {
                    **base,
                    "region_full_name": "경기도 규제지역(과천시)",
                    "region_scope": "regulated",
                },
                OUT,
                "v",
            ),
            make_receipt(
                "loan_calc",
                {
                    **base,
                    "region_full_name": "경기도(규제지역 제외)",
                    "region_scope": "unregulated",
                },
                {**OUT, "area": "capital", "max_price": 500_000_000},
                "v",
            ),
        ]

    async def attest(r: Receipt) -> bool:
        return True

    async def retrieve(q: str) -> list[Evidence]:
        return []

    async def write(req: WriteRequest) -> str:
        seen.append(req)
        return "{{집값1}} / {{집값2}}"

    out = await run_chat(ChatDeps(classify, calc, attest, retrieve, write), "경기도 집", [], {})
    assert [r.inputs["region_scope"] for r in out.receipts] == ["regulated", "unregulated"]
    assert len(seen[0].receipts) == 2
    assert SPLIT_NOTICE in out.notices
