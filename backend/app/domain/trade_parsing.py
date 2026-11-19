"""공공데이터포털 실거래 응답의 값 하나하나를 우리 형식으로 바꾸는 순수 함수.

응답 값은 모두 문자열로 온다. 형식은 실제 응답으로 확인했다(2026-11-18, tests/fixtures/datago/, ADR-0002).
- 금액: 만 원 단위, 콤마 포함 ("68,630")
- 해제 여부: 해제가 아니면 공백 한 칸(" ")
- 계약일: dealYear·dealMonth·dealDay 세 필드
"""

import hashlib
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from enum import StrEnum

MANWON = 10_000  # 1만 원


class DealKind(StrEnum):
    BROKERED = "brokered"  # 중개거래
    DIRECT = "direct"  # 직거래
    UNKNOWN = "unknown"  # 값이 없음 (오래된 자료 등)


def parse_amount_manwon(raw: str) -> int:
    """'96,000'(만 원) → 960_000_000(원).

    금액은 항상 원 단위 정수로 저장한다(AGENTS.md 불변조건).
    """
    text = raw.strip().replace(",", "")
    if not text.isdigit():
        raise ValueError(f"금액 형식이 아닙니다: {raw!r}")
    return int(text) * MANWON


def parse_area_m2(raw: str) -> Decimal:
    """'84.9712' → Decimal('84.97'). 면적은 ㎡, 소수 둘째 자리까지 쓴다."""
    try:
        area = Decimal(raw.strip())
    except InvalidOperation as e:
        raise ValueError(f"면적 형식이 아닙니다: {raw!r}") from e
    if area <= 0:
        raise ValueError(f"면적은 0보다 커야 합니다: {raw!r}")
    return area.quantize(Decimal("0.01"))


def parse_optional_area_m2(raw: str | None) -> Decimal | None:
    text = (raw or "").strip()
    return parse_area_m2(text) if text else None


def parse_deal_date(year: str, month: str, day: str) -> date:
    return date(int(year), int(month), int(day))


def parse_canceled(raw: str | None) -> bool:
    """해제(취소) 여부. 해제된 거래는 'O'로 표시되고, 아니면 공백이다."""
    return (raw or "").strip().upper() == "O"


def parse_canceled_on(raw: str | None) -> date | None:
    """해제 사유 발생일. 아직 해제된 거래 샘플을 보지 못해 형식을 확정하지 못했다.

    알려진 후보 형식("26.10.20", "20261020")을 시도하고, 맞지 않으면 None을 돌려준다.
    해제 여부(canceled) 자체는 parse_canceled로 판단하므로 집계에는 영향이 없다.
    """
    text = (raw or "").strip()
    for fmt in ("%y.%m.%d", "%Y%m%d", "%Y-%m-%d"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def parse_deal_kind(raw: str | None) -> DealKind:
    text = (raw or "").strip()
    if text == "중개거래":
        return DealKind.BROKERED
    if text == "직거래":
        return DealKind.DIRECT
    return DealKind.UNKNOWN


def parse_floor(raw: str | None) -> int | None:
    """층. 지하층은 음수로 온다. 단독·다가구처럼 층이 없는 유형은 None."""
    text = (raw or "").strip()
    if not text:
        return None
    return int(text)


def parse_optional_int(raw: str | None) -> int | None:
    text = (raw or "").strip()
    return int(text) if text.isdigit() else None


def make_dedup_key(*parts: object) -> str:
    """값들로 고정 길이 키(SHA-256 16진수 64자)를 만든다. API에는 거래 고유번호가 없다."""
    text = "\x1f".join("" if p is None else str(p).strip() for p in parts)
    return hashlib.sha256(text.encode()).hexdigest()
