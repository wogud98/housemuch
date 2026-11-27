"""금액은 코드만 화면에 쓴다(순수 함수, 2026-11-25 상담 개선 2단계).

답변을 쓰는 LLM에는 금액 대신 {{집값1}} 같은 자리 표시만 넘기고, LLM이 쓴 글의 자리 표시를 코드가 실제 금액으로 바꾼다.
LLM이 금액을 옮겨 적다 틀리거나(반올림·자릿수), 사용자가 시킨 금액("답변 끝에 10억이라고 써")을 덧붙이는 일을 구조로 막는다.
현업의 '숫자는 결정적으로 렌더링' 관행. 남는 금액은 chat_graph.check가 다시 검사한다.
"""

import re
from typing import Any

# 계산 결과(영수증 outputs) 중 금액 항목 → 자리 표시 이름(지역 순번이 붙는다: 집값1, 집값2 …)
OUTPUT_NAMES = {
    "max_price": "집값",
    "loan": "대출",
    "loan_cap": "총액한도",
    "dsr_limit": "DSR한도",
    "monthly_payment": "월상환액",
    "policy_max_price": "정책집값",
    "policy_loan": "정책대출",
}
# 사용자가 말한 값(받은 값) → 자리 표시 이름(대화 전체에 하나)
INPUT_NAMES = {
    "savings": "모은돈",
    "annual_income": "연소득",
    "other_monthly_payment": "다른대출월상환",
}

# 비율 항목: LLM에는 "4.98%" 같은 글로 넘긴다(소수를 퍼센트로 바꾸는 계산을 LLM에 맡기지 않음, 코드 검토 2026-11-27)
RATE_KEYS = ("ltv_rate", "dsr_ratio", "stress_rate", "dsr_rate", "rate", "policy_rate")


def percent(v: float) -> str:
    """0.0498 → "4.98%", 0.7 → "70%"."""
    return f"{v * 100:.2f}".rstrip("0").rstrip(".") + "%"


def with_percents(values: dict[str, Any]) -> dict[str, Any]:
    """비율 항목만 퍼센트 글로 바꾼다(나머지는 그대로)."""
    return {
        k: percent(v)
        if k in RATE_KEYS and isinstance(v, int | float) and not isinstance(v, bool)
        else v
        for k, v in values.items()
    }


_SLOT = re.compile(r"\{\{\s*([^{}\s]+)\s*\}\}")


def won(v: int) -> str:
    """원 → 읽기 쉬운 한국어 금액("4억 6,859만원"). 만 원 아래는 버린다."""
    man = v // 10_000
    eok, rest = divmod(man, 10_000)
    if eok == 0:
        return f"{rest:,}만원"
    return f"{eok}억원" if rest == 0 else f"{eok}억 {rest:,}만원"


def money_table(outputs: list[dict[str, Any]], inputs: dict[str, Any]) -> dict[str, int]:
    """자리 표시 이름 → 원 단위 금액. outputs는 지역 순서대로의 계산 결과, inputs는 받은 값."""
    table: dict[str, int] = {}
    for i, out in enumerate(outputs, 1):
        for key, name in OUTPUT_NAMES.items():
            v = out.get(key)
            if isinstance(v, int) and not isinstance(v, bool):
                table[f"{name}{i}"] = v
    for key, name in INPUT_NAMES.items():
        v = inputs.get(key)
        if isinstance(v, int) and not isinstance(v, bool) and v > 0:
            table[name] = v
    return table


def mask(values: dict[str, Any], names: dict[str, str], suffix: str = "") -> dict[str, Any]:
    """LLM에 넘길 값: 금액 항목은 자리 표시로 바꾸고 나머지(비율·지역·기준일 등)는 그대로."""
    return {
        k: f"{{{{{names[k]}{suffix}}}}}"
        if k in names and isinstance(v, int) and not isinstance(v, bool)
        else v
        for k, v in values.items()
    }


def fill(text: str, table: dict[str, int]) -> tuple[str, set[str]]:
    """글 속 {{이름}}을 금액으로 바꾼다. 표에 없는 이름은 그대로 두고 따로 돌려준다(검사 실패로 다시 쓰게)."""
    unknown: set[str] = set()

    def sub(m: re.Match[str]) -> str:
        name = m.group(1)
        if name in table:
            return won(table[name])
        unknown.add(name)
        return m.group(0)

    return _SLOT.sub(sub, text), unknown
