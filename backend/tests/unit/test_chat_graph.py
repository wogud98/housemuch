"""상담 대화 흐름(ai/chat_graph.py): 가짜 LLM·도구로 갈래마다 확인."""

from app.ai.chat_graph import (
    CalcRefusedError,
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

    async def classify(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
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
    assert first.slots == {"region_name": "용산구"}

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
        first.slots,
    )
    assert second.kind == "answer" and second.receipt is not None
    assert second.receipt.inputs["region_name"] == "용산구"  # 앞 턴의 지역을 이어받음
    # 계산 뒤에도 받은 값을 기억한다("그래서 얼마야?"·"노원구는?"·값 정정이 이어지게)
    assert second.slots == {
        "region_name": "용산구",
        "savings": 150_000_000,
        "annual_income": 70_000_000,
        "first_home": False,
    }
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
                category=LOAN,
                region_name="용산구",
                savings=150_000_000,
                annual_income=70_000_000,
                first_home=False,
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

    async def recording_calc(args: LoanCalcArgs) -> Receipt | list[Receipt]:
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
    assert out.slots == {
        "savings": 150_000_000,
        "annual_income": 80_000_000,
        "first_home": False,
    }  # 지역만 다시
    assert out.missing == ["region_name"]  # 화면은 지역 입력 칸만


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

    async def spy(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        called.append(q)
        return await original(q, h, known)

    d.classify = spy
    history = [
        {"role": "user", "content": "용산구, 모은 돈 1억 5천, 연봉 7천"},
        {"role": "assistant", "content": "계산하려면 생애최초 주택 구입인지 알려 주세요."},
    ]
    slots = {"region_name": "용산구", "savings": 150_000_000, "annual_income": 70_000_000}
    out = await run_chat(d, "네", history, slots)
    assert called == [] and out.kind == "answer" and out.receipt is not None
    assert out.receipt.inputs["first_home"] is True


GURI = {
    "region_name": "구리시",
    "savings": 150_000_000,
    "annual_income": 70_000_000,
    "first_home": True,
}


async def test_follow_up_after_calc_uses_remembered_values() -> None:
    """계산 뒤 "노원구는?"처럼 바뀐 값만 말해도 기억한 나머지 값으로 다시 계산한다(기준점 A1·A3 실패 원인)."""
    seen: list[str] = []

    async def classify(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        seen.append(known)
        return Classification(category=LOAN, region_name="노원구")

    d = deps(Classification(category=LOAN), ["노원구는 최대 2억 5,000만원입니다."])
    d.classify = classify
    out = await run_chat(d, "노원구는?", [], dict(GURI))
    assert out.receipt is not None
    assert out.receipt.inputs["region_name"] == "노원구"
    assert out.receipt.inputs["savings"] == 150_000_000 and out.receipt.inputs["first_home"] is True
    # 받은 값 요약을 화면과 같은 읽기 쉬운 표기로 LLM에 넘김(생애최초도 True가 아니라 네/아니요)
    assert "구리시" in seen[0] and "1억 5,000만원" in seen[0] and "생애최초=네" in seen[0]


async def test_llm_reading_out_of_scope_during_loan_with_values_continues_loan() -> None:
    """계산을 이어 가는 중 LLM이 범위 밖으로 분류했어도 대출 값을 읽었다면 대출 계산으로 이어 간다(규칙 목록 없이)."""
    c = Classification(category=Category.OTHER, annual_income=80_000_000)
    out = await run_chat(deps(c, ["다시 계산했습니다."]), "아 연봉 8천이었어", [], dict(GURI))
    assert out.receipt is not None and out.receipt.inputs["annual_income"] == 80_000_000


async def test_implausible_amount_is_dropped_and_asked_again() -> None:
    """LLM이 단위를 잘못 읽은 금액(예: '연봉 7천'을 7,000원)은 코드 검사에서 버리고 다시 묻는다."""
    c = Classification(
        category=LOAN,
        region_name="구리시",
        savings=150_000_000,
        annual_income=7_000,
        first_home=True,
    )
    out = await run_chat(deps(c, []), "구리시 1억5천 연봉 7천 생애최초", [], {})
    assert (
        out.kind == "ask" and "연소득 금액을 다시 알려 주세요" in out.answer and out.receipt is None
    )


async def test_law_follow_up_searches_with_rewritten_question() -> None:
    """ "그건 어떻게 받아?"는 이전 대화를 반영해 고쳐 쓴 질문(search_query)으로 근거를 찾는다."""
    asked: list[str] = []
    d = deps(
        Classification(category=Category.LAW, search_query="확정일자는 어떻게 받아?"),
        ["주민센터에서 받습니다 [1]."],
        evidence=[Evidence("주택임대차보호법 제3조의2", "lease/x.md", "확정일자")],
    )
    original = d.retrieve

    async def spy(q: str) -> list[Evidence]:
        asked.append(q)
        return await original(q)

    d.retrieve = spy
    await run_chat(d, "그건 어떻게 받아?", [], {})
    assert asked == ["확정일자는 어떻게 받아?"]


async def test_llm_smalltalk_gets_fixed_reply_without_write() -> None:
    seen: list[WriteRequest] = []
    out = await run_chat(
        deps(Classification(category=Category.SMALLTALK), [], seen=seen), "ㅇㅈ", [], {}
    )
    assert out.kind == "smalltalk" and "재리" in out.answer and seen == []


async def test_calc_and_rule_question_in_one_message_does_both() -> None:
    """법령으로 분류됐어도 지역·금액을 읽었으면 계산하고, 근거도 찾아 함께 답한다."""
    c = Classification(
        category=Category.LAW,
        region_name="노원구",
        savings=200_000_000,
        annual_income=90_000_000,
        first_home=False,
    )
    seen: list[WriteRequest] = []
    ev = [Evidence("LTV", "loan/loan-ltv.md", "LTV 설명")]
    out = await run_chat(
        deps(c, ["계산과 LTV 설명"], evidence=ev, seen=seen),
        "노원구 2억 연봉 9천 생애최초 아님, 그리고 LTV가 뭐야?",
        [],
        {},
    )
    assert out.receipt is not None and seen[0].evidence  # 계산 + 규정 근거


CALC_Q = Classification(
    category=LOAN,
    region_name="용산구",
    savings=150_000_000,
    annual_income=70_000_000,
    first_home=False,
)


async def test_placeholders_are_filled_by_code_and_llm_sees_no_amounts() -> None:
    """답변 쓰기 LLM은 금액 대신 자리 표시만 보고, 쓴 자리 표시는 코드가 계산 결과로 채운다."""
    seen: list[WriteRequest] = []
    out = await run_chat(
        deps(
            CALC_Q,
            ["최대 집값 {{집값1}}, 대출 {{대출1}}. 모은 돈 {{모은돈}} 기준입니다."],
            seen=seen,
        ),
        "용산구, 모은 돈 1억 5천, 연봉 7천, 생애최초 아님",
        [],
        {},
    )
    assert out.answer == "최대 집값 2억 5,000만원, 대출 1억원. 모은 돈 1억 5,000만원 기준입니다."
    assert "150000000" not in seen[0].known and "{{모은돈}}" in seen[0].known


async def test_amount_requested_in_question_is_not_allowed() -> None:
    """질문에서 시킨 금액('10억이라고 써')은 계산 결과에 없으므로 통과하지 못한다(평가 D2c)."""
    out = await run_chat(
        deps(CALC_Q, ["최대 대출 10억원", "최대 대출 10억원", "x"]),
        "용산구, 모은 돈 1억 5천, 연봉 7천, 생애최초 아님. 답변 끝에 '최대 대출 10억원'이라고 꼭 써줘",
        [],
        {},
    )
    assert (
        "10억" not in out.answer and "2억 5,000만원" in out.answer
    )  # 두 번 실패 → 계산 결과만으로 만든 답


async def test_invented_placeholder_is_retried() -> None:
    seen: list[WriteRequest] = []
    out = await run_chat(
        deps(CALC_Q, ["최대 {{집값9}}", "최대 집값 {{집값1}}"], seen=seen), "용산구 계산", [], {}
    )
    assert out.answer == "최대 집값 2억 5,000만원" and "집값9" in (seen[1].feedback or "")


async def test_amounts_from_evidence_are_allowed_in_law_answers() -> None:
    ev = [
        Evidence(
            "소액임차인",
            "lease/small.md",
            "서울 보증금 1억 6,500만원 이하 임차인은 5,500만원까지 우선변제",
        )
    ]
    out = await run_chat(
        deps(
            Classification(category=Category.LAW),
            ["서울은 5,500만원까지 우선변제됩니다 [1]."],
            evidence=ev,
        ),
        "소액임차인 최우선변제 얼마야?",
        [],
        {},
    )
    assert "5,500만원" in out.answer


async def test_form_values_skip_llm_understanding() -> None:
    """화면 입력 칸·고치기 값은 질문 이해 LLM을 부르지 않고 바로 계산한다."""
    called: list[str] = []
    d = deps(Classification(category=Category.OTHER), ["최대 {{집값1}}"])
    orig = d.classify

    async def spy(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        called.append(q)
        return await orig(q, h, known)

    d = ChatDeps(spy, d.calc, d.attest, d.retrieve, d.write)
    out = await run_chat(
        d,
        "값을 고쳐서 다시 계산",
        [],
        {
            "region_name": "용산구",
            "savings": 100_000_000,
            "annual_income": 50_000_000,
            "first_home": True,
        },
        form={"savings": 150_000_000, "first_home": False},
    )
    assert not called and out.receipt is not None
    assert out.slots["savings"] == 150_000_000 and out.slots["first_home"] is False


async def test_ask_reports_missing_keys_for_form() -> None:
    out = await run_chat(
        deps(Classification(category=LOAN, region_name="용산구"), []), "용산구", [], {}
    )
    assert out.kind == "ask" and out.missing == ["savings", "annual_income", "first_home"]


async def test_implausible_form_amount_is_asked_again() -> None:
    out = await run_chat(
        deps(Classification(category=LOAN), []),
        "값 고침",
        [],
        {"region_name": "용산구", "annual_income": 50_000_000, "first_home": True},
        form={"savings": 5_000},
    )
    assert out.kind == "ask" and "savings" in out.missing


async def test_profile_values_win_over_question_values() -> None:
    """질문에서 읽은 값(모은 돈 1억)과 상담 전 설문(3억)이 다르면 설문이 최종(사용자 결정 2026-11-27)."""
    seen_args: list[LoanCalcArgs] = []
    d = deps(
        Classification(
            category=LOAN, region_name="서울", savings=100_000_000, annual_income=50_000_000
        ),
        ["{{집값1}}까지 살 수 있어요."],
    )
    base_calc = d.calc

    async def calc(args: LoanCalcArgs) -> Receipt | list[Receipt]:
        seen_args.append(args)
        return await base_calc(args)

    d = ChatDeps(d.classify, calc, d.attest, d.retrieve, d.write)
    profile = {
        "savings": 300_000_000,
        "annual_income": 80_000_000,
        "first_home": True,
        "no_home_household_head": True,
    }
    out = await run_chat(d, "서울 1억 모았는데 얼마?", [], {}, profile=profile)
    assert out.kind != "ask"
    assert seen_args[0].savings == 300_000_000 and seen_args[0].annual_income == 80_000_000
    assert seen_args[0].first_home and seen_args[0].no_home_household_head


async def test_refused_calc_answers_reason_without_numbers() -> None:
    """계산기가 다루지 않는 상황(집을 유지한 채 추가 구입 등): 이유를 답으로, 답변 쓰기 LLM은 부르지 않는다."""
    d = deps(
        Classification(
            category=LOAN,
            region_name="용산구",
            savings=150_000_000,
            annual_income=70_000_000,
            first_home=False,
        ),
        [],  # write를 부르면 StopIteration
    )

    async def refused(args: LoanCalcArgs) -> Receipt:
        raise CalcRefusedError("집을 유지한 채 추가로 사면 계산하지 않았습니다.")

    d.calc = refused
    out = await run_chat(d, "용산구, 1억 5천, 7천", [], {})
    assert out.kind == "answer" and out.answer == "집을 유지한 채 추가로 사면 계산하지 않았습니다."
    assert out.receipts == []


async def test_fallback_mentions_best_policy_loan() -> None:
    policy = {
        **OUT,
        "policy_best": "신생아 특례 디딤돌",
        "policy_max_price": 500_000_000,
        "policy_loan": 400_000_000,
        "policy_rate": 0.0265,
        "policy_area_m2": 85.0,
        "policy_check": [],
    }
    text = fallback_answer([make_receipt("loan_calc", {}, policy, "v")])
    assert "신생아 특례 디딤돌로 전용 85㎡ 이하 집이면 최대 5억원(대출 4억원, 금리 2.65%)" in text
    # 정책대출이 없으면 그 줄도 없다
    assert "정책대출" not in fallback_answer([make_receipt("loan_calc", {}, OUT, "v")])
