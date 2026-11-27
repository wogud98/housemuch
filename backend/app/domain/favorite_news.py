"""즐겨찾기 NEW·신고가(순수 함수, 사용자 결정 2026-11-27).

- NEW: 우리 사이트에 처음 올라온 지 하루(24시간) 안의 거래가 있다. 기준은 trades.first_seen_at(매일 재수집이 채움).
  거래일로는 언제 올라왔는지 알 수 없다(3주 전 계약이 오늘 신고될 수 있음).
- 신고가: 최근 5주(한국 날짜, 거래일 기준) 안 거래끼리만 비교한다(사용자 결정 2026-11-28). 같은 단지·같은 전용면적에서
  5주 안의 앞 거래보다 비싼 거래가 있으면 신고가. 5주 안에 그런 거래가 없으면 표시하지 않는다.
  신고는 계약 뒤 30일 안에 하므로 5주면 늦게 올라온 거래도 잡는다. 5주 안 앞 거래가 없으면(첫 거래) 갱신이 아니다.
- 해제된 거래는 둘 다 세지 않는다(가져오는 쪽에서 뺌).
- 그 거래들도 보여 준다(사용자 요청 2026-11-28: 그 매물을 볼 수 있게): 즐겨찾기마다 신고가와 NEW를 번갈아 NEWS_LIMIT건.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

NEW_WINDOW = timedelta(hours=24)
HIGH_WINDOW_DAYS = 35  # 5주
MIN_PRIOR_TRADES = 1  # 5주 안 앞 거래가 이만큼은 있어야 "갱신"
NEWS_LIMIT = 5  # 즐겨찾기 하나에 보여 줄 거래 수


@dataclass(frozen=True)
class RecentTrade:
    id: int
    complex_id: int | None
    region_code: str
    first_seen_at: datetime | None
    deal_date: date
    price_krw: int
    prev_max_krw: int | None  # 같은 단지·같은 전용면적에서 5주 안, 이 거래 전의 최고가(없으면 None)
    prev_count: int = 0  # 5주 안 그 전 거래 수


@dataclass(frozen=True)
class NewsPick:
    trade_id: int
    is_new: bool
    is_high: bool


@dataclass(frozen=True)
class FavoriteNews:
    new_trades: int = 0  # 최근 하루 안에 올라온 거래 수
    new_high: bool = False  # 최근 5주 안 거래 중 신고가가 있음
    picks: tuple[NewsPick, ...] = ()  # 보여 줄 거래(신고가 먼저, 그다음 최근에 올라온 순)


def windows(now: datetime, today_kst: date) -> tuple[datetime, date]:
    """(이 시각 이후 올라온 거래가 NEW, 이 날짜 이후 거래일이 신고가 후보)."""
    return now - NEW_WINDOW, today_kst - timedelta(days=HIGH_WINDOW_DAYS)


def is_record(t: RecentTrade) -> bool:
    return (
        t.prev_max_krw is not None
        and t.prev_count >= MIN_PRIOR_TRADES
        and t.price_krw > t.prev_max_krw
    )


def news_for(
    trades: Iterable[RecentTrade],
    *,
    seen_since: datetime,
    deal_since: date,
    complex_id: int | None = None,
    region_prefix: str | None = None,
) -> FavoriteNews:
    """즐겨찾기 하나(단지 또는 지역 앞자리)의 NEW·신고가."""
    mine = [
        t
        for t in trades
        if (complex_id is not None and t.complex_id == complex_id)
        or (region_prefix is not None and t.region_code.startswith(region_prefix))
    ]
    flagged = [
        (
            t,
            t.first_seen_at is not None and t.first_seen_at >= seen_since,
            t.deal_date >= deal_since and is_record(t),
        )
        for t in mine
    ]
    # 보여 줄 거래: 신고가(최근 거래일 순)와 NEW(최근에 올라온 순)를 번갈아 골라, 칩이 붙은 종류가 목록에 꼭 보이게
    # (신고가만 5건으로 차서 NEW 칩의 거래가 안 보이던 문제, 2026-11-28). 둘 다인 거래는 신고가 쪽에 한 번
    highs = sorted((f for f in flagged if f[2]), key=lambda f: f[0].deal_date, reverse=True)
    news = sorted(
        (f for f in flagged if f[1] and not f[2]),
        key=lambda f: f[0].first_seen_at or datetime.min.replace(tzinfo=UTC),
        reverse=True,
    )
    picks: list[NewsPick] = []
    for i in range(max(len(highs), len(news))):
        for group in (highs, news):
            if i < len(group) and len(picks) < NEWS_LIMIT:
                t, new, high = group[i]
                picks.append(NewsPick(t.id, new, high))
    return FavoriteNews(
        new_trades=sum(1 for _, new, _ in flagged if new),
        new_high=bool(highs),
        picks=tuple(picks),
    )
