"""즐겨찾기 "새 거래·신고가" 규칙(사용자 승인 2026-11-27). 순수 함수만(테스트 대상).

새 거래 = 즐겨찾기를 마지막으로 본 뒤 우리 DB에 들어온 거래(거래 id가 그때의 가장 큰 id보다 큼).
거래일이 아니라 들어온 순서로 보는 이유: 실거래는 계약 뒤 30일 안에 신고되어(부동산 거래신고 등에 관한 법률 제3조)
본 뒤에 들어온 거래의 거래일이 본 날보다 앞설 수 있다.
다만 과거 거래를 한꺼번에 채워 넣을 때(5년치 채우기) 오래된 거래가 새 거래로 보이지 않게,
거래일이 본 날보다 신고 기한 + 하루 넘게 앞서면 세지 않는다.

신고가 = 새 거래 중 같은 단지·같은 전용면적에서 그 거래일 이전 최고가보다 비싼 거래(이전 거래가 없으면 신고가 아님).
DB에서 세므로 규칙은 repositories/favorites.news_for_user에 있다.
"""

from datetime import date, timedelta

REPORT_WINDOW_DAYS = 30  # 실거래 신고 기한(계약일부터)
NEWS_MARGIN_DAYS = 1  # 날짜 경계(한국 시간 자정) 여유


def news_cutoff(seen_day: date) -> date:
    """이 날짜 이후(포함) 거래일만 새 거래로 센다. seen_day = 마지막으로 본 날(한국 시간)."""
    return seen_day - timedelta(days=REPORT_WINDOW_DAYS + NEWS_MARGIN_DAYS)
