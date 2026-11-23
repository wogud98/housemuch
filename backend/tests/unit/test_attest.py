"""계산 영수증 지문과 답변 금액 검사(domain/attest.py)."""

from app.domain.attest import (
    amounts_in,
    extract_amounts,
    make_receipt,
    receipt_digest,
    unattested_amounts,
)


def test_receipt_digest_is_stable_and_sensitive() -> None:
    r = make_receipt("loan_calc", {"savings": 1, "b": 2}, {"max_price": 250_000_000}, "2026-11-23")
    assert r.digest == receipt_digest(
        "loan_calc", {"b": 2, "savings": 1}, {"max_price": 250_000_000}, "2026-11-23"
    )
    assert r.digest != receipt_digest(
        "loan_calc", {"b": 2, "savings": 1}, {"max_price": 260_000_000}, "2026-11-23"
    )
    assert r.digest != receipt_digest(
        "loan_calc", {"b": 2, "savings": 1}, {"max_price": 250_000_000}, "2026-12-01"
    )


def test_extract_korean_amounts() -> None:
    assert extract_amounts("최대 2억 5,000만원까지") == {250_000_000}
    assert extract_amounts("대출 1억원, 월 47만 7,415원") == {
        100_000_000,
        477_415 // 10_000 * 10_000 + 7_415,
    }
    assert extract_amounts("보증금 3.5억") == {350_000_000}
    assert extract_amounts("LTV 40%, 제7조, 2026년") == set()


def test_unattested_amounts_flags_invented_numbers() -> None:
    allowed = amounts_in(
        {"max_price": 250_000_000, "loan": 100_000_000, "ltv_rate": 0.4, "years": 30}
    ) | {150_000_000}
    assert (
        unattested_amounts("최대 2억 5,000만원, 대출 1억원, 모은 돈 1억 5,000만원", allowed)
        == set()
    )
    assert unattested_amounts("대출은 3억원까지 가능합니다", allowed) == {300_000_000}
    assert unattested_amounts("약 2억 5,001만원", allowed) == set()  # 만 원 단위 반올림 차이는 허용
