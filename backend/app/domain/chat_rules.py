"""상담 글을 LLM 없이 읽는 규칙(순수 함수). 애매함이 전혀 없는 경우에만 쓴다(2026-11-25 설계 변경).

값 읽기(금액·생애최초·지역)는 LLM이 하고 코드가 검사한다(chat_graph.validate_values). 표현을 목록으로 늘리는
규칙은 끝이 없고 새 버그를 만들어서(예: "생애최초 아님"을 생애최초로 읽음) 걷어냈다. 여기 남은 것은 두 가지뿐이다.
- 메시지 전체가 한 낱말인 인사·감사·반응("안녕", "ㄱㅅ", "ㅋㅋ"): 정해진 안내(LLM 0회). 그 밖의 잡담은 LLM이 분류한다.
- 생애최초를 물은 바로 뒤의 정확한 "네/아니요": 버튼 값과 같은 수준의 확실한 답.
"""

import re

GREETING_REPLY = (
    "안녕하세요, 재리예요! 이런 걸 도와드릴 수 있어요.\n"
    "· 대출 한도와 살 수 있는 최대 집값 계산: 지역, 모은 돈, 연봉, 생애최초 여부를 알려 주세요.\n"
    "· 전월세·대출 규정 설명: 예) 확정일자는 왜 받아야 해?\n"
    "예시: 구리시, 생애최초, 모은 돈 1억 5천, 연봉 7천이면?"
)
THANKS_REPLY = "도움이 됐다니 다행이에요. 더 궁금한 게 있으면 편하게 물어봐 주세요."
REACT_REPLY = "헤헤, 고마워요! 대출 한도나 전월세 규정이 궁금하면 언제든 물어봐 주세요."

_GREETINGS = {"안녕", "안녕하세요", "하이", "ㅎㅇ", "hi", "hello", "재리야", "재리"}
_THANKS = {
    "고마워",
    "고마워요",
    "고맙습니다",
    "감사",
    "감사해요",
    "감사합니다",
    "ㄱㅅ",
    "ㄳ",
    "땡큐",
    "thanks",
    "thx",
}
_REACTS = {"ㅋ", "ㅎ", "굿", "좋아", "좋아요", "오", "와", "대박", "ㅇㅋ", "오케이", "ok"}

_YES = {"네", "넵", "예", "응", "어", "ㅇㅇ", "맞아", "맞아요", "yes"}
_NO = {"아니", "아니요", "아니오", "아뇨", "ㄴㄴ", "no"}


def _normalize(text: str) -> str:
    """공백·문장부호를 빼고, 같은 글자 반복은 하나로("ㅋㅋㅋ"→"ㅋ", "고마워~~"→"고마워")."""
    t = re.sub(r"[\s.!?~,…·]+", "", text.strip().lower())
    return re.sub(r"(.)\1+", r"\1", t)


def smalltalk_reply(text: str) -> str | None:
    """메시지 전체가 한 낱말 인사·감사·반응이면 정해진 답. 아니면 None(LLM이 판단)."""
    t = _normalize(text)
    if t in _GREETINGS:
        return GREETING_REPLY
    if t in _THANKS:
        return THANKS_REPLY
    if t in _REACTS:
        return REACT_REPLY
    return None


def yes_no(text: str) -> bool | None:
    """메시지 전체가 정확한 '네/아니요'면 True/False, 아니면 None(LLM이 판단)."""
    t = _normalize(text)
    if t in _YES:
        return True
    if t in _NO:
        return False
    return None


def asked_first_home(history: list[dict[str, str]]) -> bool:
    """직전 상담 답이 생애최초 여부를 물었는가."""
    for m in reversed(history):
        if m.get("role") == "assistant":
            return "생애최초" in m.get("content", "")
    return False
