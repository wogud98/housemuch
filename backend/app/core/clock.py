"""한국 시간(사용자 화면·거래 기준일·질문 수 구간·정기 작업 시각은 모두 한국 시간).

한 곳에만 둔다(2026-11-27 정리: 같은 정의가 서비스 4곳·작업 1곳에 따로 있고, 일부는 ZoneInfo를 직접 불렀다).
한국은 서머타임이 없어 고정 오프셋(+09:00)으로 충분하다(ZoneInfo 데이터에 기대지 않음).
"""

from datetime import date, datetime, timedelta, timezone

KST = timezone(timedelta(hours=9), name="KST")


def now_kst() -> datetime:
    return datetime.now(KST)


def today_kst() -> date:
    return now_kst().date()
