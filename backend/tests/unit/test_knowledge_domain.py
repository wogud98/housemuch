"""지식 문서 해석·조각내기·근거 사용 가능 여부(domain/knowledge.py)."""

from datetime import date

import pytest

from app.domain.knowledge import KnowledgeFormatError, chunk_doc, parse_doc, usable_as_evidence

DOC = """---
type: Statute
title: "주택임대차보호법 제7조(차임 등의 증감청구권)"
status: draft
verified: { by: agent:sonnet, at: 2026-11-23T17:00:00+09:00 }
stale_after: 2027-05-23T00:00:00+09:00
effective_from: 2026-01-02
effective_to: null
---
# 요지
증액은 20분의 1을 넘지 못한다.

# 원문
제7조(차임 등의 증감청구권)
① 당사자는 ...
② 제1항에 따른 증액청구는 ...
"""


def test_parse_and_chunk() -> None:
    doc = parse_doc("lease/x.md", DOC)
    assert doc.doc_type == "Statute" and doc.status == "draft" and not doc.human_verified
    assert doc.effective_from == date(2026, 1, 2) and doc.effective_to is None
    chunks = chunk_doc(doc)
    assert [c.content.splitlines()[1] for c in chunks] == ["[요지]", "[원문]"]
    assert all(c.content.startswith("주택임대차보호법 제7조") for c in chunks)  # 조각마다 제목
    assert len({c.content_hash for c in chunks}) == 2


def test_long_section_splits_at_paragraphs() -> None:
    long = DOC.replace("① 당사자는 ...", "① " + "가" * 900).replace(
        "② 제1항에 따른 증액청구는 ...", "② " + "나" * 900
    )
    chunks = chunk_doc(parse_doc("lease/x.md", long), limit=1000)
    assert len(chunks) == 3 and all(len(c.content) < 1100 for c in chunks)


def test_evidence_requires_stable_and_human_and_in_force() -> None:
    draft = parse_doc("a.md", DOC)
    assert not usable_as_evidence(draft, date(2026, 11, 23))
    agent_only = parse_doc("a.md", DOC.replace("status: draft", "status: stable"))
    assert not usable_as_evidence(agent_only, date(2026, 11, 23))  # 모델 검토만으로는 안 됨
    human = parse_doc(
        "a.md",
        DOC.replace("status: draft", "status: stable").replace(
            "verified: { by: agent:sonnet, at: 2026-11-23T17:00:00+09:00 }",
            "verified:\n  - { by: agent:sonnet, at: 2026-11-23T17:00:00+09:00 }\n  - { by: human:owner, at: 2026-11-24T10:00:00+09:00 }",
        ),
    )
    assert usable_as_evidence(human, date(2026, 11, 23))
    assert not usable_as_evidence(human, date(2025, 12, 31))  # 시행 전
    delegated = parse_doc(
        "a.md",
        DOC.replace("status: draft", "status: stable").replace(
            "verified: { by: agent:sonnet, at: 2026-11-23T17:00:00+09:00 }",
            "verified:\n  - { by: agent:opus, at: 2026-11-24T10:00:00+09:00, delegated_by: human:owner }",
        ),
    )
    assert usable_as_evidence(delegated, date(2026, 11, 24))  # 사람이 맡긴 확인은 인정(기록에 남음)


def test_missing_frontmatter_or_type() -> None:
    with pytest.raises(KnowledgeFormatError):
        parse_doc("a.md", "# 제목만")
    with pytest.raises(KnowledgeFormatError):
        parse_doc("a.md", "---\ntitle: x\n---\n본문")
