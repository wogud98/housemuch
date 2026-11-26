"""상담 규칙(domain/chat_rules.py): 애매함이 없는 경우만 규칙으로 읽고, 나머지는 LLM에 맡긴다(None)."""

import pytest

from app.domain.chat_rules import (
    GREETING_REPLY,
    REACT_REPLY,
    THANKS_REPLY,
    asked_first_home,
    smalltalk_reply,
    yes_no,
)


@pytest.mark.parametrize(
    ("text", "reply"),
    [
        ("안녕", GREETING_REPLY),
        ("안녕하세요!", GREETING_REPLY),
        ("고마워~~", THANKS_REPLY),
        ("ㄱㅅ", THANKS_REPLY),
        ("ㄳㄳ", THANKS_REPLY),
        ("ㅋㅋㅋ", REACT_REPLY),
        ("대박!", REACT_REPLY),
        # 한 낱말이 아니면 규칙으로 판단하지 않고 LLM에 맡긴다(줄임말·유행어·섞인 질문 모두)
        ("땡삼", None),
        ("지리노", None),
        ("고마워! 근데 노원은?", None),
        ("안녕, 구리에 집 사고 싶어", None),
        ("확정일자가 뭐야", None),
    ],
)
def test_smalltalk_only_exact_single_words(text: str, reply: str | None) -> None:
    assert smalltalk_reply(text) == reply


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("네", True),
        ("넵!", True),
        ("응", True),
        ("아니요", False),
        ("아뇨.", False),
        # 문장이면 LLM이 읽는다(부정·이중부정·덧말을 규칙 목록으로 쫓지 않음)
        ("생애최초 아님", None),
        ("네 처음이에요", None),
        ("구리시", None),
    ],
)
def test_yes_no_only_exact_answers(text: str, expected: bool | None) -> None:
    assert yes_no(text) is expected


def test_asked_first_home_reads_last_assistant_turn() -> None:
    h = [
        {"role": "user", "content": "구리"},
        {"role": "assistant", "content": "계산하려면 생애최초 주택 구입인지 알려 주세요."},
    ]
    assert asked_first_home(h) and not asked_first_home([])
