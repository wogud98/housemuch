"""개인 식별 정보 지우기(domain/pii.py): 식별자는 지우고, 계산에 필요한 금액·지역은 남긴다."""

from app.domain.pii import scrub


def test_scrubs_identifiers() -> None:
    s = scrub(
        "저는 900101-1234567이고 010-1234-5678, a.b@ex.com 으로 연락 주세요. 계좌 110-123-456789"
    )
    assert "1234567" not in s and "5678" not in s and "ex.com" not in s and "456789" not in s
    assert "[주민번호]" in s and "[전화번호]" in s and "[이메일]" in s and "[계좌번호]" in s


def test_scrubs_detailed_address_but_keeps_area() -> None:
    s = scrub("대전 유성구 봉명동 101동 1203호에 살아요. 예전엔 테헤란로 152, 산 25-3번지")
    assert "1203" not in s and "152" not in s and "25-3" not in s
    assert "대전 유성구 봉명동" in s and "테헤란로" in s


def test_keeps_money_and_area_numbers() -> None:
    s = scrub("모은 돈 1억 5천, 연봉 7,000만 원, 84㎡ 아파트, 금리 4.5%, 30년")
    assert s == "모은 돈 1억 5천, 연봉 7,000만 원, 84㎡ 아파트, 금리 4.5%, 30년"
