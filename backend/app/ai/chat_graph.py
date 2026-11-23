"""상담 챗봇 대화 흐름(LangGraph, ADR-0004·0007).

    분류 ─┬─ 대출 계산 ─ (빠진 정보? → 되묻기) ─ 계산 → 실행 확인 ─┐
          ├─ 법령·규정 ───────────────────────────────────────────┤→ 근거 검색 → 답변 쓰기 → 숫자 검사 ─(실패 1회: 다시 쓰기 / 2회: 안전한 기본 답변)
          └─ 범위 밖 → 안내

- 숫자는 계산 도구(영수증)만 만든다. 답변의 금액이 영수증·사용자 입력에 없으면 다시 쓰게 하고, 그래도 안 되면 기본 답변으로 바꾼다.
- 검색된 문서와 사용자 글은 "데이터"로만 넘긴다(지시와 섞지 않음, 프롬프트 인젝션 방어). 실제 LLM 호출은 ChatDeps로 받는다(테스트는 가짜).
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any, Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field

from app.domain.attest import Receipt, amounts_in, extract_amounts, unattested_amounts
from app.domain.loan_calc import Binding
from app.schemas.chat import LoanCalcArgs


class Category(StrEnum):
    LOAN = "loan_calc"
    LAW = "law"
    OTHER = "out_of_scope"


class Classification(BaseModel):
    """LLM이 질문을 분류하고, 대출 계산이면 말한 값만 채운다(말하지 않은 값은 비운다)."""

    category: Category = Field(
        description="loan_calc(대출 한도·살 수 있는 집값 계산), law(임대차·대출 규정 설명), out_of_scope"
    )
    region_name: str | None = Field(None, description="살 집 지역 이름(말했으면)")
    savings: int | None = Field(None, description="모은 돈(원). '1억 5천'은 150000000")
    annual_income: int | None = Field(None, description="연소득(원)")
    other_monthly_payment: int | None = Field(None, description="매달 갚는 다른 대출(원)")
    first_home: bool | None = Field(None, description="생애최초 주택 구입이면 true")
    rate: float | None = Field(None, description="대출 금리(연, 0.045 = 4.5%)")
    years: Literal[30, 40] | None = None


REQUIRED = {"region_name": "살 집이 있는 지역", "savings": "모은 돈", "annual_income": "연소득"}


@dataclass(frozen=True)
class Evidence:
    title: str
    doc_path: str
    content: str


@dataclass(frozen=True)
class WriteRequest:
    question: str
    history: list[dict[str, str]]
    category: Category
    receipt: Receipt | None
    evidence: list[Evidence]
    feedback: str | None = None  # 숫자 검사에 걸렸을 때 다시 쓰라는 안내


@dataclass
class ChatDeps:
    classify: Callable[[str, list[dict[str, str]]], Awaitable[Classification]]
    calc: Callable[[LoanCalcArgs], Awaitable[Receipt]]
    attest: Callable[[Receipt], Awaitable[bool]]
    retrieve: Callable[[str], Awaitable[list[Evidence]]]
    write: Callable[[WriteRequest], Awaitable[str]]


class ChatState(TypedDict, total=False):
    question: str  # 개인정보를 지운 뒤
    history: list[dict[str, str]]
    pending: dict[str, Any]  # 앞 턴에서 받은 대출 계산 값(되묻기 이어받기)
    classification: Classification
    receipt: Receipt | None
    evidence: list[Evidence]
    answer: str
    kind: str  # answer | ask | refuse | error
    notices: list[str]
    attempts: int


@dataclass
class ChatOutcome:
    answer: str
    kind: str
    receipt: Receipt | None
    evidence: list[Evidence]
    pending: dict[str, Any]
    notices: list[str] = field(default_factory=list)


def _won(v: int) -> str:
    man = v // 10_000
    eok, rest = divmod(man, 10_000)
    if eok == 0:
        return f"{rest:,}만원"
    return f"{eok}억원" if rest == 0 else f"{eok}억 {rest:,}만원"


_BINDING = {
    Binding.LTV: "LTV",
    Binding.CAP: "대출 총액 한도",
    Binding.DSR: "DSR",
    Binding.NONE: "대출 없이",
}


def fallback_answer(receipt: Receipt) -> str:
    """숫자 검사를 통과하지 못했을 때: 영수증 숫자만으로 만드는 기본 답변(LLM 없음)."""
    o = receipt.outputs
    why = _BINDING.get(Binding(o["binding"]), o["binding"])
    return (
        f"계산 결과, 살 수 있는 최대 집값은 {_won(o['max_price'])}이고 최대 대출 금액은 {_won(o['loan'])}입니다"
        f"({why} 한도 기준, 금리 {o['rate'] * 100:.2f}%·{o['years']}년, 규정 기준일 {o['as_of']}). "
        "실제 대출 한도는 금융기관 심사로 정해집니다."
    )


def build_graph(deps: ChatDeps) -> Any:
    async def classify(s: ChatState) -> ChatState:
        c = await deps.classify(s["question"], s.get("history", []))
        return {"classification": c, "attempts": 0, "notices": [], "receipt": None, "evidence": []}

    def route(s: ChatState) -> str:
        return s["classification"].category.value

    async def gather(s: ChatState) -> ChatState:
        merged = dict(s.get("pending", {}))
        for k, v in s["classification"].model_dump(exclude={"category"}).items():
            if v is not None:
                merged[k] = v
        return {"pending": merged}

    def need_more(s: ChatState) -> str:
        return "ask" if [k for k in REQUIRED if s["pending"].get(k) in (None, "")] else "calc"

    async def ask(s: ChatState) -> ChatState:
        missing = [REQUIRED[k] for k in REQUIRED if s["pending"].get(k) in (None, "")]
        return {
            "answer": f"계산하려면 {', '.join(missing)}을(를) 알려 주세요. 입력한 소득·자산은 저장하지 않습니다.",
            "kind": "ask",
        }

    async def calc(s: ChatState) -> ChatState:
        args = LoanCalcArgs(
            **{k: v for k, v in s["pending"].items() if k in LoanCalcArgs.model_fields}
        )
        receipt = await deps.calc(args)
        if not await deps.attest(receipt):
            return {
                "receipt": None,
                "kind": "error",
                "answer": "계산 결과를 확인하지 못해 답할 수 없습니다. 잠시 뒤 다시 시도해 주세요.",
            }
        return {"receipt": receipt}

    def after_calc(s: ChatState) -> str:
        return "end" if s.get("kind") == "error" else "retrieve"

    async def retrieve(s: ChatState) -> ChatState:
        ev = await deps.retrieve(s["question"])
        notices = list(s.get("notices", []))
        if not ev and s["classification"].category is Category.LAW:
            notices.append("확인된 근거 문서가 아직 없어 일반적인 안내만 합니다.")
        return {"evidence": ev, "notices": notices}

    def after_retrieve(s: ChatState) -> str:
        if s["classification"].category is Category.LAW and not s["evidence"]:
            return "no_evidence"
        return "write"

    async def no_evidence(s: ChatState) -> ChatState:
        return {
            "kind": "answer",
            "answer": "이 질문에 답할 수 있는 확인된 근거 문서가 아직 없습니다. 법령은 국가법령정보센터(law.go.kr)에서 원문을 확인해 주세요.",
        }

    async def write(s: ChatState) -> ChatState:
        text = await deps.write(
            WriteRequest(
                question=s["question"],
                history=s.get("history", []),
                category=s["classification"].category,
                receipt=s.get("receipt"),
                evidence=s.get("evidence", []),
                feedback=s.get("answer")
                and f"앞 답변에 확인되지 않은 금액이 있었습니다: {s['answer']}",
            )
        )
        return {"answer": text, "kind": "answer", "attempts": s.get("attempts", 0) + 1}

    async def check(s: ChatState) -> ChatState:
        allowed = extract_amounts(s["question"]) | {
            int(v)
            for v in s.get("pending", {}).values()
            if isinstance(v, int) and not isinstance(v, bool)
        }
        receipt = s.get("receipt")
        if receipt is not None:
            allowed |= amounts_in(receipt.outputs)
        bad = unattested_amounts(s["answer"], allowed)
        if not bad:
            return {}
        if s.get("attempts", 0) < 2:
            return {"answer": ", ".join(_won(b) for b in sorted(bad)), "kind": "retry"}
        if receipt is not None:
            return {"answer": fallback_answer(receipt), "kind": "answer"}
        return {
            "answer": "확인되지 않은 숫자가 섞여 답을 드릴 수 없습니다. 질문을 바꿔 다시 물어봐 주세요.",
            "kind": "error",
        }

    def after_check(s: ChatState) -> str:
        return "write" if s.get("kind") == "retry" else "end"

    async def refuse(s: ChatState) -> ChatState:
        return {
            "kind": "refuse",
            "answer": "하우스머치 상담은 주택 구입 대출 한도 계산과 주택 임대차·대출 규정 안내만 도와드립니다.",
        }

    # LangGraph 1.2의 add_node 타입 정의가 TypedDict 상태를 받는 async 함수를 겹치는 오버로드로 잘못 거른다(동작은 정상).
    # 그래서 그래프 변수만 Any로 둔다. 노드 함수 자체의 타입은 그대로 검사된다.
    g: Any = StateGraph(ChatState)
    g.add_node("classify", classify)
    g.add_node("gather", gather)
    g.add_node("ask", ask)
    g.add_node("calc", calc)
    g.add_node("retrieve", retrieve)
    g.add_node("no_evidence", no_evidence)
    g.add_node("write", write)
    g.add_node("check", check)
    g.add_node("refuse", refuse)
    g.add_edge(START, "classify")
    g.add_conditional_edges(
        "classify",
        route,
        {
            Category.LOAN.value: "gather",
            Category.LAW.value: "retrieve",
            Category.OTHER.value: "refuse",
        },
    )
    g.add_conditional_edges("gather", need_more, {"ask": "ask", "calc": "calc"})
    g.add_conditional_edges("calc", after_calc, {"end": END, "retrieve": "retrieve"})
    g.add_conditional_edges(
        "retrieve", after_retrieve, {"no_evidence": "no_evidence", "write": "write"}
    )
    g.add_edge("write", "check")
    g.add_conditional_edges("check", after_check, {"write": "write", "end": END})
    for n in ("ask", "no_evidence", "refuse"):
        g.add_edge(n, END)
    return g.compile()


async def run_chat(
    deps: ChatDeps, question: str, history: list[dict[str, str]], pending: dict[str, Any]
) -> ChatOutcome:
    """question은 개인정보를 이미 지운 글이어야 한다(services.chat이 지운다)."""
    graph = build_graph(deps)
    s: ChatState = await graph.ainvoke(
        {"question": question, "history": history, "pending": pending}
    )
    pending_out = (
        {} if s.get("receipt") else s.get("pending", {})
    )  # 계산을 마치면 이어받을 값은 비운다
    return ChatOutcome(
        answer=s["answer"],
        kind=s.get("kind", "answer"),
        receipt=s.get("receipt"),
        evidence=s.get("evidence", []),
        pending=pending_out,
        notices=s.get("notices", []),
    )
