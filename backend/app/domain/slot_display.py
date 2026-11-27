"""받은 값(대화 동안 기억하는 대출 계산 값)을 사람이 읽는 말로(순수 함수, 2026-11-25 상담 개선 3단계).

화면의 "이렇게 이해했어요" 줄과 답변 쓰기 LLM에 넘기는 받은 값 요약이 같은 표기를 쓴다.
"""

from typing import Any

from app.domain.money_render import won

LABELS = {
    "region_name": "지역",
    "savings": "모은 돈",
    "annual_income": "연소득",
    "other_monthly_payment": "다른 대출 월 상환",
    "first_home": "생애최초",
    "rate": "금리",
    "years": "만기",
}


def display(key: str, value: Any) -> str:
    if key == "first_home":
        return "네" if value else "아니요"
    if key == "rate" and isinstance(value, int | float):
        return f"{value * 100:.2f}%"
    if key == "years":
        return f"{value}년"
    if isinstance(value, int) and not isinstance(value, bool):
        return won(value)
    return str(value)


def describe(slots: dict[str, Any]) -> list[dict[str, Any]]:
    """[{key, label, display, value}] — LABELS 순서, 빈 값은 뺀다. value는 화면 고치기 칸의 처음 값."""
    return [
        {
            "key": k,
            "label": label,
            "display": "모름(아니요로 계산)"
            if k == "first_home" and slots[k] is False and slots.get("first_home_unknown")
            else display(k, slots[k]),
            "value": slots[k],
        }
        for k, label in LABELS.items()
        if slots.get(k) not in (None, "")
    ]
