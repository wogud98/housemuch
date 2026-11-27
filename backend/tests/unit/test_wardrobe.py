"""재리 옷장 뽑기 규칙(domain/wardrobe.py)."""

from datetime import UTC, date, datetime, timedelta

import pytest

from app.domain.wardrobe import (
    COOLDOWN,
    DAILY_OPENS,
    DRAW_HATS,
    WELCOME_HAT,
    Tier,
    draw,
    odds,
    open_state,
)


def test_first_chest_always_wins_with_weights_over_100() -> None:
    o = odds(set(), first=True)
    assert o == pytest.approx({"stray": 0.5, "house": 0.375, "divine": 0.125})
    assert "miss" not in o


def test_later_chests_have_20_percent_miss() -> None:
    o = odds({"cap"}, first=False)
    assert o == pytest.approx({"stray": 0.4, "house": 0.3, "divine": 0.1, "miss": 0.2})


def test_completed_tier_share_goes_to_the_rest_in_proportion() -> None:
    # 사용자 예: 길냥이급을 다 모으면 집냥이 60% · 묘신 20% · 꽝 20%
    o = odds({"cap", "sunvisor"}, first=False)
    assert o == pytest.approx({"house": 0.6, "divine": 0.2, "miss": 0.2})
    assert odds(set(DRAW_HATS), first=False) == {}  # 다 모으면 상자 없음


def test_draw_picks_by_tier_then_among_hats_left() -> None:
    owned = {"cap"}
    assert draw(owned, first=False, r_tier=0.0, r_hat=0.0) == "sunvisor"  # 길냥이급에 남은 하나
    assert draw(owned, first=False, r_tier=0.45, r_hat=0.0) == "rabbit"  # 0.4~0.7 집냥이급
    assert draw(owned, first=False, r_tier=0.75, r_hat=0.99) == "devil"  # 0.7~0.8 묘신급
    assert draw(owned, first=False, r_tier=0.85, r_hat=0.5) is None  # 0.8~1 꽝
    assert draw(set(), first=True, r_tier=0.999999, r_hat=0.0) == "witch"  # 첫 상자는 꽝 없음
    # 중복 없음: 어떤 난수든 이미 가진 모자는 나오지 않는다
    for i in range(100):
        got = draw(owned, first=False, r_tier=i / 100, r_hat=(i * 7 % 100) / 100)
        assert got is None or got not in owned


def test_welcome_hat_is_not_in_the_draw() -> None:
    assert WELCOME_HAT not in DRAW_HATS
    assert {t for t in DRAW_HATS.values()} == set(Tier)


def test_three_opens_a_day_and_ten_minutes_apart() -> None:
    now = datetime(2026, 11, 28, 3, 0, tzinfo=UTC)
    today = date(2026, 11, 28)
    fresh = open_state(None, 0, None, now, today)
    assert (fresh.opens_left, fresh.next_open_at) == (DAILY_OPENS, None)
    waiting = open_state(today, 1, now - timedelta(minutes=3), now, today)
    assert waiting.opens_left == 2 and waiting.next_open_at == now - timedelta(minutes=3) + COOLDOWN
    assert open_state(today, 3, now - timedelta(hours=1), now, today).opens_left == 0
    # 날짜가 바뀌면 다시 3번
    assert (
        open_state(today - timedelta(days=1), 3, now - timedelta(hours=9), now, today).opens_left
        == 3
    )
