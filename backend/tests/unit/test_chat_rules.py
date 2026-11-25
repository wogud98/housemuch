"""상담 규칙(domain/chat_rules.py): 잡담, 말로 쓴 금액, 생애최초 답."""

import pytest

from app.domain.chat_rules import (
    GREETING_REPLY,
    REACT_REPLY,
    THANKS_REPLY,
    asked_first_home,
    first_home_answer,
    money_fields,
    parse_amounts,
    smalltalk_reply,
)


@pytest.mark.parametrize(
    ("text", "reply"),
    [
        ("안녕", GREETING_REPLY),
        ("안녕하세요!", GREETING_REPLY),
        ("재리야", GREETING_REPLY),
        ("고마워", THANKS_REPLY),
        ("감사합니다", THANKS_REPLY),
        ("ㄱㅅ", THANKS_REPLY),
        ("ㄳㄳ", THANKS_REPLY),
        ("땡큐", THANKS_REPLY),
        ("땡삼", THANKS_REPLY),
        ("쌩유~", THANKS_REPLY),
        ("올~", REACT_REPLY),
        ("오오오", REACT_REPLY),
        ("ㅋㅋㅋ", REACT_REPLY),
        ("지리노", REACT_REPLY),
        ("지린다 ㄷㄷ", REACT_REPLY),
        ("대박", REACT_REPLY),
        ("굿굿", REACT_REPLY),
        ("올리면 어떻게 돼", None),  # '올'로 시작해도 반응이 아님
        ("오늘 금리 얼마야", None),
        ("안녕, 구리에 집 사고 싶어", None),  # 상담 내용이 있으면 잡담이 아님
        ("확정일자가 뭐야", None),
        ("1억 5천", None),
    ],
)
def test_smalltalk(text: str, reply: str | None) -> None:
    assert smalltalk_reply(text) == reply


@pytest.mark.parametrize(
    ("text", "won"),
    [
        ("1억5천", [150_000_000]),
        ("1억 5천만원", [150_000_000]),
        ("2억", [200_000_000]),
        ("7천", [70_000_000]),  # 집값·연봉 대화의 '7천'은 7천만 원
        ("3500만", [35_000_000]),
        ("5,000만원", [50_000_000]),
        ("150000000원", [150_000_000]),
        ("1억 5000", [150_000_000]),
        ("84㎡ 30년 만기 4.5%", []),  # 단위 없는 숫자는 금액 아님
        ("모은 돈 1억 5천, 연봉 7천", [150_000_000, 70_000_000]),
    ],
)
def test_parse_amounts(text: str, won: list[int]) -> None:
    assert [a.won for a in parse_amounts(text)] == won


@pytest.mark.parametrize(
    ("text", "fields"),
    [
        (
            "구리시, 모은 돈 1억 5천, 연봉 7천",
            {"savings": 150_000_000, "annual_income": 70_000_000},
        ),
        ("연봉 8천에 1억 모았어", {"annual_income": 80_000_000, "savings": 100_000_000}),
        ("현금 2억 있고 소득은 6천", {"savings": 200_000_000, "annual_income": 60_000_000}),
        ("매달 갚는 대출 50만", {"other_monthly_payment": 500_000}),
        ("집값 5억이면?", {}),  # 무엇인지 모르는 금액은 채우지 않는다
    ],
)
def test_money_fields(text: str, fields: dict[str, int]) -> None:
    assert money_fields(text) == fields


@pytest.mark.parametrize(
    ("text", "asked", "expected"),
    [
        ("생애최초예요", False, True),
        ("처음 사는 집이야", False, True),
        ("생애최초 아니에요", False, False),
        ("노원구 2억 연봉 9천 생애최초 아님", False, False),  # '아님' 버그(평가 기준점)
        ("생애최초 아냐", False, False),
        ("생애최초는 아녜요", False, False),
        ("생애최초 해당 안 됨", False, False),
        ("생애최초 해당 없음", False, False),
        ("전에 산 적 있어", False, False),
        ("네", True, True),
        ("응 맞아", True, True),
        ("아니요", True, False),
        ("네", False, None),  # 묻지 않았으면 '네'만으로는 모른다
        ("구리시", True, None),
    ],
)
def test_first_home(text: str, asked: bool, expected: bool | None) -> None:
    assert first_home_answer(text, asked) is expected


def test_asked_first_home_reads_last_assistant_turn() -> None:
    h = [
        {"role": "user", "content": "구리"},
        {"role": "assistant", "content": "계산하려면 생애최초 주택 구입인지 알려 주세요."},
    ]
    assert asked_first_home(h) and not asked_first_home([])
