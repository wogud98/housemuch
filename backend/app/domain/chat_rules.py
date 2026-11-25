"""상담 글을 LLM 없이 먼저 읽는 규칙(순수 함수). LLM 호출을 줄이고, LLM이 놓친 값을 채운다.

- 인사·감사 같은 짧은 잡담은 정해진 안내로 답한다(LLM 0회).
- 말로 쓴 금액("1억5천", "연봉 7천", "3500만")을 원 단위로 읽고, 앞뒤 낱말로 모은 돈·연소득·다른 대출 상환을 가린다.
- 직전에 생애최초인지 물었으면 "네/아니요" 같은 짧은 답을 바로 읽는다.
"""

import re
from dataclasses import dataclass

# ── 잡담 ────────────────────────────────────────────────────────────
_GREET = re.compile(
    r"^(안녕|하이|헬로|hi|hello|ㅎㅇ|ㅎ2|반가|처음 ?뵙|재리야?|저기요|여보세요|하잉|방가)"
)
_THANKS = re.compile(
    r"^(고마|고맙|감사|감삼|감사링|땡큐|땡스|땡삼|땡쓰|쌩큐|쌩유|thank|thx|ㄱㅅ|ㄳ|잘 ?알겠|알겠|오케|ok|ㅇㅋ|오키|넵|넹|웅|좋아요?$|덕분)"
)
# 칭찬·감탄·반응: "올~", "오오", "ㅋㅋ", "굿", "짱", "대박", "지린다/지리노", "최고", "쩐다", "나이스"
_REACT = re.compile(
    r"^(올+[~!]*$|오+[~!]*$|와+[~!]*$|ㅋ+|ㅎ+|굿|굳|짱|대박|지리|지린|지렸|최고|쩐다|쩔어|나이스|멋지|멋져|훌륭|똑똑|오지|good|nice|cool|wow|👍|❤|😀|😂)"
)
_TOPIC = re.compile(
    r"대출|전세|월세|집|매매|확정일자|보증금|계약|연봉|모은|억|만원|구입|살 수|이사|금리|DSR|LTV",
    re.I,
)

GREETING_REPLY = (
    "안녕하세요, 재리예요! 이런 걸 도와드릴 수 있어요.\n"
    "· 대출 한도와 살 수 있는 최대 집값 계산: 지역, 모은 돈, 연봉, 생애최초 여부를 알려 주세요.\n"
    "· 전월세·대출 규정 설명: 예) 확정일자는 왜 받아야 해?\n"
    "예시: 구리시, 생애최초, 모은 돈 1억 5천, 연봉 7천이면?"
)
THANKS_REPLY = "도움이 됐다니 다행이에요. 더 궁금한 게 있으면 편하게 물어봐 주세요."
REACT_REPLY = "헤헤, 고마워요! 대출 한도나 전월세 규정이 궁금하면 언제든 물어봐 주세요."


def smalltalk_reply(text: str) -> str | None:
    """짧은 인사·감사·칭찬이면 정해진 답, 아니면 None(상담 질문이거나 규칙이 모르는 말 → LLM이 판단)."""
    t = text.strip().lower()
    if not t or len(t) > 20 or _TOPIC.search(t) or re.search(r"\d", t):
        return None
    if _GREET.search(t):
        return GREETING_REPLY
    if _THANKS.search(t):
        return THANKS_REPLY
    if _REACT.search(t):
        return REACT_REPLY
    return None


# ── 금액 ────────────────────────────────────────────────────────────
# "1억 5천", "1억5천만", "2억", "7천", "7천만", "3500만", "5,000만원", "150000000원"
_AMOUNT = re.compile(
    r"(?<![\d.])(?=\d)"  # 숫자에서 시작(앞 공백·다른 숫자 중간에서 시작하지 않게)
    r"(?:(\d+(?:\.\d+)?)\s*억\s*)?"
    r"(?:(\d[\d,]*)\s*천\s*)?"
    r"(?:(\d[\d,]*)\s*백\s*)?"
    r"(?:(\d[\d,]*)\s*만\s*)?"
    r"(\d[\d,]*)?\s*(원)?"
)


def _num(text: str | None) -> float:
    return float(text.replace(",", "")) if text else 0.0


@dataclass(frozen=True)
class Amount:
    start: int
    end: int
    won: int


def parse_amounts(text: str) -> list[Amount]:
    """말로 쓴 금액들. 억 단위가 있으면 뒤의 '천'은 천만, 억이 없어도 '7천'처럼 홀로 쓴 천은 천만 원으로 읽는다
    (집값·연봉 대화에서 "7천"은 7천만 원). 단위가 하나도 없는 맨 숫자는 '원'이 붙어야 금액으로 본다."""
    out: list[Amount] = []
    for m in _AMOUNT.finditer(text):
        eok, cheon, baek, man, plain, won_unit = m.groups()
        has_unit = any((eok, cheon, baek, man))
        if not has_unit and not (plain and won_unit):
            continue
        won = _num(eok) * 100_000_000
        # 천·백 뒤에 '만'이 있든 없든 만 원 단위(1억5천 = 1억5천만, 7천 = 7천만)
        won += _num(cheon) * 10_000_000 + _num(baek) * 1_000_000
        won += _num(man) * 10_000
        if plain and not has_unit:
            won += _num(plain)
        elif plain and man is None and (cheon or baek or eok):
            won += _num(plain) * 10_000  # "1억 2천 5" 같은 드문 표기는 만 원으로
        if won >= 10_000:
            out.append(Amount(m.start(), m.end(), round(won)))
    return out


_INCOME = re.compile(r"연봉|연소득|소득|버는|벌어|급여")
_SAVINGS = re.compile(
    r"모은|모았|모아|저축|자산|현금|종잣돈|시드|가진 ?돈|있는 ?돈|자기 ?자본|목돈|예금"
)
_DEBT = re.compile(r"매달|월 ?상환|다달이|다른 ?대출|갚는|갚고")


def money_fields(text: str) -> dict[str, int]:
    """금액마다 같은 쉼표 구간에서 앞쪽 낱말을 먼저 보고(없으면 바로 뒤 낱말) 모은 돈·연소득·다른 대출 월 상환을 가린다."""
    rules = (("other_monthly_payment", _DEBT), ("annual_income", _INCOME), ("savings", _SAVINGS))
    fields: dict[str, int] = {}
    prev_end = 0
    for a in parse_amounts(text):
        # 앞쪽 낱말은 앞 금액 뒤부터만(앞 금액의 낱말을 다시 쓰지 않게)
        before = re.split(r"[,，.\n]", text[prev_end : a.start])[-1][-12:]
        prev_end = a.end
        after = re.split(r"[,，.\n]", text[a.end :])[0][:6]
        for window in (before, after):
            name = next((n for n, pat in rules if pat.search(window)), None)
            if name:
                fields.setdefault(name, a.won)
                break
    return fields


# ── 생애최초 ────────────────────────────────────────────────────────
# 부정: "아니/아님/아냐/아녜요/않/X" — "생애최초 아님"을 생애최초로 읽던 버그(2026-11-25 평가 A5b·B2c·D3b)
_NEG = r"(아니|아님|아냐|아녜|아뇨|않|안 ?(됨|돼|되|해)|해당 ?(안|없)|x\b|X\b)"
_FIRST_YES = re.compile(
    r"생애 ?최초(?!.{0,6}" + _NEG + r")|처음 ?(사|구입|사는|구매)|첫 ?집|무주택"
)
_FIRST_NO = re.compile(
    r"생애 ?최초.{0,4}"
    + _NEG
    + r"|처음.{0,4}"
    + _NEG
    + r"|두 ?번째|전에 ?(산|샀|사 ?봤)|집이? ?있|유주택|갈아타"
)
_YES = re.compile(r"^(네|넵|예|응|어|ㅇㅇ|맞아|맞아요|그래|그렇|처음|네 ?맞|yes)")
_NO = re.compile(r"^(아니|아뇨|아닌|ㄴㄴ|no|노)")


def first_home_answer(text: str, asked: bool) -> bool | None:
    """생애최초면 True, 아니면 False, 모르면 None. 직전에 물었으면(asked) '네/아니요'만으로도 읽는다."""
    t = text.strip()
    if _FIRST_NO.search(t):
        return False
    if _FIRST_YES.search(t):
        return True
    if asked and len(t) <= 15:
        if _NO.search(t):
            return False
        if _YES.search(t):
            return True
    return None


def asked_first_home(history: list[dict[str, str]]) -> bool:
    """직전 상담 답이 생애최초 여부를 물었는가."""
    for m in reversed(history):
        if m.get("role") == "assistant":
            return "생애최초" in m.get("content", "")
    return False
