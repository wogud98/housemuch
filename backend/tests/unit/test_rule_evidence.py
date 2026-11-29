"""대출 규칙 근거 검사(domain/rule_evidence.py)와 실제 rules.json·rules.evidence.json.

사용자 지적(2026-11-28): 은행 DSR 40%가 그 값이 없는 문서를 출처로 달고 있었다. 값마다 원문 문장을 붙이고,
그 문장에 값이 실제로 쓰여 있는지·출처 표시가 근거와 같은지를 테스트로 막는다(원문에 문장이 있는지는 scripts/check_rule_sources.py).
"""

import json
from pathlib import Path

import pytest

from app.domain.rule_evidence import area_mentioned, check, mentions, quote_found, value_forms

LOAN = Path(__file__).parents[3] / "knowledge" / "loan"


@pytest.mark.parametrize(
    ("value", "text"),
    [
        (0.4, "은행권 40% , 2금융권 50%"),
        (0.002, "규제지역 가산금리 0.2%p"),
        (0.035, "연 3.5%"),
        (1.0, "DTI 100% 이내"),
        (600_000_000, "6억원 이하 공부상 주택"),
        (360_000_000, "최대 3.6억원"),
        (360_000_000, "3억 6천만원"),
        (85_000_000, "신혼부부 8천5백만원 이하"),
        (85_000_000, "8,500만원"),
        (85_000_000, "8.5천만원"),
        (511_000_000, "순자산 5.11억원 이하"),
        (0.021, "연 2.10%"),
        (0.03, "3.0% 이상"),
        (70_000_000, "70백만원 이하"),
        (30, "만기 10, 15, 20, 30년"),
        (85.0, "전용면적 85㎡ 이하"),
    ],
)
def test_value_is_mentioned_as_written_in_originals(value: float, text: str) -> None:
    assert mentions(text, value)


@pytest.mark.parametrize(
    ("value", "text"),
    [
        (0.0285, '"LOANRATE" : "2.85"'),
        (0.04, '"LOANRATE7" : "4.00"'),
        (0.0315, '"LOANRATE3" : "3.15"'),
    ],
)
def test_bare_percent_data_reads_plain_numbers(value: float, text: str) -> None:
    # 공식 금리 데이터는 %를 빼고 숫자만 쓴다(근거에 bare_percent 표시)
    assert mentions(text, value, bare_percent=True)
    assert not mentions(text, value)


@pytest.mark.parametrize(
    ("value", "text"),
    [
        (600_000_000, "36억원"),  # 앞에 숫자가 붙으면 다른 값
        (0.4, "140%"),
        (30, "300년"),
        (0.4, "DSR 규제 적용 중"),  # 값이 없는 문장(이번에 잡으려던 경우)
    ],
)
def test_other_numbers_do_not_count(value: float, text: str) -> None:
    assert not mentions(text, value)


def test_value_forms_cover_korean_money_units() -> None:
    assert {"6억", "60000만"} <= value_forms(600_000_000)
    assert "8천5백만" in value_forms(85_000_000)
    assert value_forms(0.4) == {"40%"}


def test_quote_found_ignores_spacing_and_allows_elision() -> None:
    doc = "DTI (총부채상환비율)\n□ 60% 이내\n (1) 담보주택 소재지가 규제지역인 경우 10%p 차감하여 적용"
    assert quote_found("60% 이내 (1) 담보주택 소재지가 규제지역인 경우", doc)
    assert quote_found("DTI … 10%p 차감하여 적용", doc)
    assert not quote_found("70% 이내", doc)
    assert not quote_found("10%p 차감 … 60% 이내", doc)  # 줄인 조각은 원문 순서대로


def test_area_mentioned_needs_every_part_of_the_name() -> None:
    quote = "서울 전역과 경기 12곳(과천, 광명, 성남시 분당구·수정구·중원구, 수원시 영통구·장안구·팔달구)"
    assert area_mentioned("서울특별시 전역", quote)
    assert area_mentioned("성남시 수정구", quote)
    assert not area_mentioned("용인시 수지구", quote)


RULES = {
    "sources": {"faq": {}, "old": {}},
    "dsr": {"bank_limit": 0.4, "source": "old"},
    "defaults": {"years": 30},
}
DOCS = {"faq": ["https://example.invalid/faq"], "old": ["https://example.invalid/old"]}


def test_check_catches_source_label_that_does_not_back_the_value() -> None:
    # 값은 FAQ 문장에 있는데 rules.json은 다른 문서를 출처로 표시: 이번에 실제로 있던 오류
    ev = {
        "documents": DOCS,
        "evidence": {
            "/dsr/bank_limit": {"source": "faq", "quote": "DSR 규제(은행권 40%)"},
            "/defaults": {"decision": "계산 기본값"},
        },
    }
    problems = check(RULES, ev)
    assert [p.pointer for p in problems] == ["/dsr/bank_limit"]
    assert "출처 표시" in problems[0].message


def test_check_catches_quote_without_the_value_and_missing_evidence() -> None:
    ev = {
        "documents": DOCS,
        "evidence": {"/dsr/bank_limit": {"source": "old", "quote": "스트레스 금리 적용비율 표"}},
    }
    messages = {p.pointer: p.message for p in check(RULES, ev)}
    assert "쓰여 있지 않음" in messages["/dsr/bank_limit"]
    assert "근거 없음" in messages["/defaults/years"]


def test_check_accepts_derived_value_with_its_formula() -> None:
    rules = {"sources": {"hf": {}}, "b": {"dti": 0.6, "dti_regulated": 0.5, "source": "hf"}}
    ev = {
        "documents": {"hf": ["https://example.invalid/hf"]},
        "evidence": {
            "/b": {
                "source": "hf",
                "quote": "DTI 60% 이내 (1) 규제지역인 경우 10%p 차감하여 적용",
                "derived": {"/dti_regulated": "60% - 10%p = 50%"},
            }
        },
    }
    assert check(rules, ev) == []


def test_every_loan_rule_value_has_matching_official_evidence() -> None:
    """실제 규칙: 값마다 근거가 있고, 근거 문장에 그 값이 쓰여 있고, 출처 표시가 근거와 같다.

    실패하면 rules.json을 고친 사람이 rules.evidence.json에 원문 문장을 붙이고 scripts/check_rule_sources.py로 원문 대조까지 한다.
    """
    rules = json.loads((LOAN / "rules.json").read_text(encoding="utf-8"))
    ev = json.loads((LOAN / "rules.evidence.json").read_text(encoding="utf-8"))
    problems = check(rules, ev)
    assert problems == [], "\n".join(f"{p.pointer}: {p.message}" for p in problems[:40])
