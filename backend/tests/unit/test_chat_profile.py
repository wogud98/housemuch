"""상담 전 설문 → 상담 계산 값(services/chat.profile_slots)."""

from app.schemas.chat import ChatRequest
from app.services.chat import profile_slots


def _req(situation: dict, amounts: dict) -> ChatRequest:  # type: ignore[type-arg]
    return ChatRequest(question="얼마?", profile={"situation": situation, "amounts": amounts})


def test_only_written_amounts_and_yes_answers_count() -> None:
    out = profile_slots(
        _req(
            {"home": "no_home", "household_head": True, "first_home": True},
            {"savings": 1, "annual_income": None},
        )
    )
    assert out == {"first_home": True, "no_home_household_head": True, "savings": 1}


def test_unknown_or_owner_is_not_inflated() -> None:
    # 모름(None)은 거짓, 처분조건부 1주택이면 생애최초·집 없는 세대주가 아니다
    assert profile_slots(
        _req({"home": "no_home", "household_head": None, "first_home": None}, {})
    ) == {
        "first_home": False,
        "no_home_household_head": False,
    }
    owner = profile_slots(
        _req({"home": "disposal_one", "household_head": True, "first_home": True}, {})
    )
    assert owner == {"first_home": False, "no_home_household_head": False}
    assert profile_slots(ChatRequest(question="얼마?")) is None
