"""근거 번호(문서 단위)가 화면 근거 목록 순서와 맞는지."""

from app.ai.chat_graph import Evidence
from app.ai.llm_steps import number_evidence


def test_evidence_numbered_per_document_in_first_seen_order() -> None:
    ev = [
        Evidence("제6조의3", "lease/a.md", "조각1"),
        Evidence("제7조", "lease/b.md", "조각2"),
        Evidence("제6조의3", "lease/a.md", "조각3"),
    ]
    text = number_evidence(ev)
    assert text.startswith("[1] 제6조의3\n조각1\n조각3")
    assert "[2] 제7조\n조각2" in text and "[3]" not in text
