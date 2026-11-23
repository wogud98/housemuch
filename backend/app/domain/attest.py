"""계산 실행 기록(영수증)과 답변 숫자 검사(ADR-0004 Attested Computation). 순수 로직.

- 영수증: 도구 이름·입력·결과·규칙 버전을 정해진 순서의 JSON으로 만들어 SHA-256 지문을 낸다.
  확인할 때는 같은 입력으로 계산을 다시 돌려 지문이 같은지 본다(LLM이 결과를 바꿔 쓰지 않았는지).
- 답변 숫자 검사: 최종 답변에 나온 금액(원·만·억)은 영수증 결과나 사용자가 말한 금액 중 하나여야 한다.
  LLM이 금액을 지어내면 걸러낸다. 비율(%)·날짜·조문 번호는 대상이 아니다.
"""

import hashlib
import json
import re
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class Receipt:
    tool: str
    inputs: dict[str, Any]
    outputs: dict[str, Any]
    rules_version: str
    digest: str


def receipt_digest(
    tool: str, inputs: dict[str, Any], outputs: dict[str, Any], rules_version: str
) -> str:
    payload = json.dumps(
        {"tool": tool, "inputs": inputs, "outputs": outputs, "rules_version": rules_version},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(payload.encode()).hexdigest()


def make_receipt(
    tool: str, inputs: dict[str, Any], outputs: dict[str, Any], rules_version: str
) -> Receipt:
    return Receipt(
        tool, inputs, outputs, rules_version, receipt_digest(tool, inputs, outputs, rules_version)
    )


_MONEY = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(억|만|원)(?:\s*(\d[\d,]*)\s*(만|원))?")


def extract_amounts(text: str) -> set[int]:
    """한국어 금액 표기 → 원 단위 정수. 예: "2억 5,000만원" → 250000000, "37만 5천 원"은 숫자 앞부분만."""
    out: set[int] = set()
    for m in _MONEY.finditer(text):
        num, unit, num2, unit2 = m.groups()
        v = float(num.replace(",", ""))
        won = v * (100_000_000 if unit == "억" else 10_000 if unit == "만" else 1)
        if num2 and unit2:
            won += float(num2.replace(",", "")) * (10_000 if unit2 == "만" else 1)
        out.add(round(won))
    return out


def unattested_amounts(answer: str, allowed: set[int], tolerance_won: int = 10_000) -> set[int]:
    """답변 속 금액 중 허용 목록(영수증 결과·사용자 입력)에 없는 것. 만 원 아래 반올림 차이는 봐준다."""
    return {
        a for a in extract_amounts(answer) if not any(abs(a - b) <= tolerance_won for b in allowed)
    }


def amounts_in(values: dict[str, Any]) -> set[int]:
    """영수증 결과에서 금액으로 쓸 수 있는 정수 값들(원 단위)."""
    return {
        int(v)
        for v in values.values()
        if isinstance(v, int) and not isinstance(v, bool) and v >= 10_000
    }
