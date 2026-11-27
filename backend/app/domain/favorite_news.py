"""즐겨찾기 NEW·신고가(순수 함수, 사용자 결정 2026-11-27).

- NEW: 우리 사이트에 처음 올라온 지 하루(24시간) 안의 거래가 있다. 기준은 trades.first_seen_at(매일 재수집이 채움).
  거래일로는 언제 올라왔는지 알 수 없다(3주 전 계약이 오늘 신고될 수 있음).
- 신고가: 거래일이 한국 날짜로 최근 5주 안이고, 같은 단지·같은 전용면적에서 그 전 최고가를 넘은 거래가 있다.
  신고는 계약 뒤 30일 안에 하므로 5주면 늦게 올라온 신고가도 잡는다(사용자 제안).
  앞 거래가 MIN_PRIOR_TRADES건 미만이면 신고가로 치지 않는다: 연립·다세대는 같은 단지·면적 거래가 1~2건뿐이라
  한 번 비싸게 팔려도 '신고가'가 돼 서울 최근 5주 연립 거래의 39%가 신고가로 나왔다(앞 거래 5건 이상이면 3%, 로컬 2026-11-28).
- 해제된 거래는 둘 다 세지 않는다(가져오는 쪽에서 뺌).
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta

NEW_WINDOW = timedelta(hours=24)
HIGH_WINDOW_DAYS = 35  # 5주
MIN_PRIOR_TRADES = 3


@dataclass(frozen=True)
class RecentTrade:
    complex_id: int | None
    region_code: str
    first_seen_at: datetime | None
    deal_date: date
    price_krw: int
    prev_max_krw: int | None  # 같은 단지·같은 전용면적에서 이 거래 전의 최고가(없으면 None)
    prev_count: int = 0  # 그 전 거래 수


@dataclass(frozen=True)
class FavoriteNews:
    new_trades: int = 0  # 최근 하루 안에 올라온 거래 수
    new_high: bool = False  # 최근 5주 안 거래 중 신고가가 있음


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
    return FavoriteNews(
        new_trades=sum(
            1 for t in mine if t.first_seen_at is not None and t.first_seen_at >= seen_since
        ),
        new_high=any(t.deal_date >= deal_since and is_record(t) for t in mine),
    )
