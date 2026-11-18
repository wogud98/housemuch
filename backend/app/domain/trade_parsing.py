"""공공데이터포털 실거래 응답의 값 하나하나를 우리 형식으로 바꾸는 순수 함수.

응답 값은 모두 문자열로 온다. 여기서는 "값의 형식"만 다루고, 어떤 필드 이름에서 값을 꺼낼지는
ingest 쪽 매핑이 정한다. (ADR-0002)

주의: 아래 형식(콤마가 들어간 만원 단위 금액, 해제 표시 "O" 등)은 여러 공개 자료에서 일치하는
내용이지만 아직 실제 응답으로 확인하지 않았다. 인증키를 받으면 실제 응답을 tests/fixtures에 저장하고
그 응답으로 다시 검증한다. (T-004)
"""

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


def parse_canceled(raw: str | None) -> bool:
    """해제(취소) 여부. 해제된 거래는 'O'로 표시되고, 아니면 빈 값이다."""
    return (raw or "").strip().upper() == "O"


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
