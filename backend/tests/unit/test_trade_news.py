from datetime import date

from app.domain.trade_news import REPORT_WINDOW_DAYS, news_cutoff


def test_news_cutoff_allows_late_reports_within_window() -> None:
    # 본 날 기준 신고 기한(30일) + 하루 전까지의 거래일은 새 거래가 될 수 있다
    assert news_cutoff(date(2026, 11, 27)) == date(2026, 10, 27)
    assert (date(2026, 11, 27) - news_cutoff(date(2026, 11, 27))).days == REPORT_WINDOW_DAYS + 1
