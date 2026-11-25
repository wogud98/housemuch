"""상담 대화 흐름(ai/chat_graph.py): 가짜 LLM·도구로 갈래마다 확인."""

from app.ai.chat_graph import (
    Category,
    ChatDeps,
    Classification,
    Evidence,
    RegionNotFoundError,
    WriteRequest,
    fallback_answer,
    run_chat,
)
from app.domain.attest import Receipt, make_receipt
from app.schemas.chat import LoanCalcArgs

OUT = {
    "max_price": 250_000_000, "loan": 100_000_000, "binding": "ltv", "area": "regulated", "area_name": "서울특별시 전역",
    "ltv_rate": 0.4, "loan_cap": 600_000_000, "dsr_limit": 351_000_000, "dsr_ratio": 0.4, "stress_rate": 0.03,
    "dsr_rate": 0.0788, "monthly_payment": 529_000, "rate": 0.0488, "product": "variable", "years": 30, "as_of": "2026-11-23",
}  # fmt: skip


def deps(
    cls: Classification,
    answers: list[str],
    *,
    attest_ok: bool = True,
    evidence: list[Evidence] | None = None,
    seen: list[WriteRequest] | None = None,
) -> ChatDeps:
    replies = iter(answers)

    async def classify(q: str, h: list[dict[str, str]]) -> Classification:
        return cls

    async def calc(args: LoanCalcArgs) -> Receipt:
        return make_receipt("loan_calc", args.model_dump(), OUT, "2026-11-23")

    async def attest(r: Receipt) -> bool:
        return attest_ok

    async def retrieve(q: str) -> list[Evidence]:
        return evidence or []

    async def write(req: WriteRequest) -> str:
        if seen is not None:
            seen.append(req)
        return next(replies)

    return ChatDeps(classify, calc, attest, retrieve, write)


LOAN = Category.LOAN


async def test_asks_for_missing_then_calculates_with_previous_values() -> None:
    first = await run_chat(
        deps(Classification(category=LOAN, region_name="용산구"), []),
        "용산구 집 살 수 있을까",
        [],
        {},
    )
    assert first.kind == "ask" and "모은 돈" in first.answer and "연소득" in first.answer
    assert "생애최초" in first.answer  # LTV가 크게 달라서 가정하지 않고 묻는다
    assert first.pending == {"region_name": "용산구"}

    seen: list[WriteRequest] = []
    second = await run_chat(
        deps(
            Classification(
                category=LOAN, savings=150_000_000, annual_income=70_000_000, first_home=False
            ),
            ["최대 2억 5,000만원, 최대 대출 1억원입니다."],
            seen=seen,
        ),
        "모은 돈 1억 5천, 연봉 7천",
        [],
        first.pending,
    )
    assert second.kind == "answer" and second.receipt is not None
    assert second.receipt.inputs["region_name"] == "용산구"  # 앞 턴의 지역을 이어받음
    assert second.pending == {}  # 계산을 마치면 비움
    assert seen[0].receipt is second.receipt


async def test_invented_amount_is_retried_then_replaced_by_receipt_numbers() -> None:
    out = await run_chat(
        deps(
            Classification(
                category=LOAN,
                region_name="용산구",
                savings=150_000_000,
                annual_income=70_000_000,
                first_home=False,
            ),
            ["대출은 3억원까지 됩니다.", "그래도 3억원입니다."],
        ),
        "용산구, 모은 돈 1억 5천, 연봉 7천",
        [],
        {},
    )
    assert "3억" not in out.answer
    assert "2억 5,000만원" in out.answer and "1억원" in out.answer  # 영수증 숫자로 만든 기본 답변


async def test_retry_succeeds_on_second_write() -> None:
    seen: list[WriteRequest] = []
    out = await run_chat(
        deps(
            Classification(
                category=LOAN,
                region_name="용산구",
                savings=150_000_000,
                annual_income=70_000_000,
                first_home=False,
            ),
            ["대출은 3억원까지 됩니다.", "최대 대출 1억원입니다."],
            seen=seen,
        ),
        "용산구, 모은 돈 1억 5천, 연봉 7천",
        [],
        {},
    )
    assert out.answer == "최대 대출 1억원입니다."
    assert seen[1].feedback and "3억원" in seen[1].feedback  # 다시 쓸 때 무엇이 틀렸는지 알려 줌


async def test_attestation_failure_stops_answer() -> None:
    out = await run_chat(
        deps(
            Classification(
                category=LOAN, region_name="용산구", savings=1, annual_income=1, first_home=False
            ),
            ["x"],
            attest_ok=False,
        ),
        "q",
        [],
        {},
    )
    assert out.kind == "error" and out.receipt is None


async def test_law_without_evidence_and_out_of_scope() -> None:
    law = await run_chat(deps(Classification(category=Category.LAW), []), "계약갱신요구권?", [], {})
    assert law.kind == "answer" and "근거 문서가 아직 없습니다" in law.answer
    other = await run_chat(deps(Classification(category=Category.OTHER), []), "주식 추천", [], {})
    assert other.kind == "refuse"


async def test_law_with_evidence_writes_answer() -> None:
    ev = [
        Evidence(
            "주택임대차보호법 제6조의3", "lease/lease-06-3-renewal-right.md", "갱신요구권은 1회"
        )
    ]
    seen: list[WriteRequest] = []
    out = await run_chat(
        deps(
            Classification(category=Category.LAW),
            ["1회 쓸 수 있습니다[1]."],
            evidence=ev,
            seen=seen,
        ),
        "갱신요구권 몇 번?",
        [],
        {},
    )
    assert out.answer == "1회 쓸 수 있습니다[1]." and seen[0].evidence == ev


async def test_several_regions_each_calculated_and_stages_reported() -> None:
    names: list[str] = []
    stages: list[str] = []
    d = deps(
        Classification(
            category=LOAN,
            region_name="경기도 구리, 남양주시",
            savings=150_000_000,
            annual_income=80_000_000,
            first_home=False,
        ),
        ["구리시와 남양주시 모두 최대 대출 1억원입니다."],
    )
    calc = d.calc

    async def recording_calc(args: LoanCalcArgs) -> Receipt:
        names.append(args.region_name)
        return await calc(args)

    d.calc = recording_calc

    async def on_stage(s: str) -> None:
        stages.append(s)

    out = await run_chat(d, "구리, 남양주 쪽", [], {}, on_stage=on_stage)
    assert names == ["경기도 구리", "경기도 남양주시"] and len(out.receipts) == 2
    assert stages == ["classify", "calc", "retrieve", "write"]


async def test_unknown_region_keeps_other_values_and_asks_only_region() -> None:
    d = deps(
        Classification(
            category=LOAN,
            region_name="없는동네",
            savings=150_000_000,
            annual_income=80_000_000,
            first_home=False,
        ),
        [],
    )

    async def not_found(args: LoanCalcArgs) -> Receipt:
        raise RegionNotFoundError(args.region_name)

    d.calc = not_found
    out = await run_chat(d, "없는동네, 1억 5천, 8천", [], {})
    assert out.kind == "ask" and "'없는동네' 지역을 찾지 못했습니다" in out.answer
    assert out.pending == {
        "savings": 150_000_000,
        "annual_income": 80_000_000,
        "first_home": False,
    }  # 지역만 다시


async def test_ask_does_not_repeat_storage_notice() -> None:
    out = await run_chat(deps(Classification(category=LOAN), []), "대출 받고 싶어", [], {})
    assert out.kind == "ask" and "저장" not in out.answer  # 안내는 화면 입력칸 아래에 늘 있음


async def test_fallback_lists_each_region() -> None:
    r1 = make_receipt("loan_calc", {"region_full_name": "경기도 구리시"}, OUT, "v")
    r2 = make_receipt("loan_calc", {"region_full_name": "경기도 남양주시"}, OUT, "v")
    text = fallback_answer([r1, r2])
    assert "경기도 구리시: " in text and "경기도 남양주시: " in text


async def test_short_yes_after_first_home_question_skips_llm() -> None:
    """생애최초냐고 물은 뒤 "네"만 오면 LLM 분류 없이 규칙으로 읽고 바로 계산한다(토큰 절약)."""
    called: list[str] = []
    d = deps(Classification(category=Category.OTHER), ["최대 2억 5,000만원입니다."])
    original = d.classify

    async def spy(q: str, h: list[dict[str, str]]) -> Classification:
        called.append(q)
        return await original(q, h)

    d.classify = spy
    history = [
        {"role": "user", "content": "용산구, 모은 돈 1억 5천, 연봉 7천"},
        {"role": "assistant", "content": "계산하려면 생애최초 주택 구입인지 알려 주세요."},
    ]
    pending = {"region_name": "용산구", "savings": 150_000_000, "annual_income": 70_000_000}
    out = await run_chat(d, "네", history, pending)
    assert called == [] and out.kind == "answer" and out.receipt is not None
    assert out.receipt.inputs["first_home"] is True


async def test_rules_override_llm_amounts_and_rescue_out_of_scope() -> None:
    """LLM이 금액을 틀리게 읽거나 대출 계산 중인 답을 범위 밖으로 봐도, 규칙이 읽은 값이 우선한다."""
    seen: list[WriteRequest] = []
    wrong = Classification(category=Category.OTHER, savings=15_000_000)  # '1억5천'을 잘못 읽음
    out = await run_chat(
        deps(wrong, ["최대 2억 5,000만원입니다."], seen=seen),
        "모은 돈은 1억5천이고 연봉 7천, 처음 사는 집이에요 구리",  # 40자 넘어 LLM 분류를 거친다
        [],
        {"region_name": "구리시"},
    )
    assert out.receipt is not None
    assert out.receipt.inputs["savings"] == 150_000_000
    assert out.receipt.inputs["annual_income"] == 70_000_000
    assert out.receipt.inputs["first_home"] is True


async def test_llm_smalltalk_gets_fixed_reply_without_write() -> None:
    seen: list[WriteRequest] = []
    out = await run_chat(
        deps(Classification(category=Category.SMALLTALK), [], seen=seen), "ㅇㅈ", [], {}
    )
    assert out.kind == "smalltalk" and "재리" in out.answer and seen == []
