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
    assert out is not None
    situation = out.pop("situation")
    assert (
        out.pop("first_home_unknown") is False
    )  # 정책대출 비교용 내 상황 전체(대화 상태에는 남기지 않음)
    assert out == {"first_home": True, "no_home_household_head": True, "savings": 1}
    assert situation["home"] == "no_home" and situation["first_home"] is True


def test_unknown_or_owner_is_not_inflated() -> None:
    # 모름(None)은 거짓, 처분조건부 1주택이면 생애최초·집 없는 세대주가 아니다
    unknown = profile_slots(
        _req({"home": "no_home", "household_head": None, "first_home": None}, {})
    )
    assert unknown is not None
    assert {k: v for k, v in unknown.items() if k not in ("situation", "first_home_unknown")} == {
        "first_home": False,
        "no_home_household_head": False,
    }
    assert unknown["situation"]["first_home"] is None  # 정책대출 쪽은 '모름' 그대로(확인 필요로)
    assert unknown["first_home_unknown"] is True  # 화면 '이렇게 이해했어요'에 모름으로
    owner = profile_slots(
        _req({"home": "disposal_one", "household_head": True, "first_home": True}, {})
    )
    assert owner is not None
    assert {k: v for k, v in owner.items() if k not in ("situation", "first_home_unknown")} == {
        "first_home": False,
        "no_home_household_head": False,
    }
    assert profile_slots(ChatRequest(question="얼마?")) is None
