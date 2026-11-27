"""즐겨찾기 NEW·신고가(domain/favorite_news.py)."""

from datetime import UTC, date, datetime, timedelta

from app.domain.favorite_news import (
    HIGH_WINDOW_DAYS,
    MIN_PRIOR_TRADES,
    RecentTrade,
    is_record,
    news_for,
    windows,
)

NOW = datetime(2026, 11, 28, 1, 0, tzinfo=UTC)  # 한국 시간 11월 28일 10시
TODAY = date(2026, 11, 28)
SEEN, DEAL = windows(NOW, TODAY)


def trade(
    *,
    id: int = 1,  # noqa: A002
    complex_id: int | None = 1,
    region: str = "1168010600",
    seen_hours_ago: float | None = None,
    deal_days_ago: int = 3,
    price: int = 700,
    prev_max: int | None = 600,
    prev_count: int = MIN_PRIOR_TRADES,
) -> RecentTrade:
    return RecentTrade(
        id=id,
        complex_id=complex_id,
        region_code=region,
        first_seen_at=None if seen_hours_ago is None else NOW - timedelta(hours=seen_hours_ago),
        deal_date=TODAY - timedelta(days=deal_days_ago),
        price_krw=price,
        prev_max_krw=prev_max,
        prev_count=prev_count,
    )


def test_windows_are_one_day_and_five_weeks() -> None:
    assert SEEN == NOW - timedelta(hours=24)
    assert DEAL == TODAY - timedelta(days=HIGH_WINDOW_DAYS) and HIGH_WINDOW_DAYS == 35


def test_record_needs_enough_prior_trades_and_a_higher_price() -> None:
    assert is_record(trade())
    assert not is_record(trade(price=600))  # 같은 값은 신고가가 아니다
    assert not is_record(trade(prev_max=None, prev_count=0))  # 첫 거래
    assert not is_record(trade(prev_count=MIN_PRIOR_TRADES - 1))  # 5주 안 앞 거래가 없음
    assert MIN_PRIOR_TRADES == 1


def test_news_per_complex_and_region() -> None:
    trades = [
        trade(id=1, seen_hours_ago=2),  # 단지 1: 오늘 올라온 신고가
        trade(
            id=2, complex_id=2, region="1168010700", seen_hours_ago=30, price=500
        ),  # 이틀 전 올라옴
        trade(id=3, complex_id=3, region="2611010100", deal_days_ago=40),  # 5주 넘은 신고가
    ]
    one = news_for(trades, seen_since=SEEN, deal_since=DEAL, complex_id=1)
    assert (one.new_trades, one.new_high) == (1, True)
    gu = news_for(trades, seen_since=SEEN, deal_since=DEAL, region_prefix="11680")
    assert (gu.new_trades, gu.new_high) == (1, True)  # 하루 넘게 지난 거래는 NEW가 아님
    busan = news_for(trades, seen_since=SEEN, deal_since=DEAL, region_prefix="26")
    assert (busan.new_trades, busan.new_high) == (0, False)  # 거래일이 5주를 넘음
    none = news_for(trades, seen_since=SEEN, deal_since=DEAL)
    assert (none.new_trades, none.new_high) == (0, False)


def test_picks_alternate_records_and_new_up_to_the_limit() -> None:
    """신고가와 NEW를 번갈아: 한쪽이 많아도 칩이 붙은 종류가 목록에 보인다."""
    from app.domain.favorite_news import NEWS_LIMIT

    highs = [trade(id=30 + i, deal_days_ago=5 + i) for i in range(NEWS_LIMIT)]  # 신고가가 한도만큼
    news = [trade(id=40 + i, seen_hours_ago=1 + i, price=500) for i in range(2)]  # NEW 2건
    old = [trade(id=50, seen_hours_ago=48, price=500)]  # 둘 다 아님 → 빼기
    got = news_for(highs + news + old, seen_since=SEEN, deal_since=DEAL, region_prefix="1168")
    # 신고가(최근 거래일)·NEW(최근에 올라옴) 번갈아
    assert [p.trade_id for p in got.picks] == [30, 40, 31, 41, 32]
    assert got.new_trades == 2 and got.new_high
    # 둘 다인 거래는 신고가 쪽에 한 번, 두 표시 모두
    both = news_for(
        [trade(id=60, seen_hours_ago=1)], seen_since=SEEN, deal_since=DEAL, complex_id=1
    )
    assert [(p.trade_id, p.is_new, p.is_high) for p in both.picks] == [(60, True, True)]
