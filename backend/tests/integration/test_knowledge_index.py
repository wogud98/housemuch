"""지식 색인: 바뀐 조각만 임베딩하고, 사라진 조각은 지운다(가짜 임베딩)."""

from collections.abc import Callable
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import KnowledgeChunk
from app.services.knowledge_index import index_knowledge

DOC = """---
type: Statute
title: "{title}"
status: draft
---
# 요지
{summary}

# 원문
원문 내용
"""


def fake_embed(calls: list[int]) -> Callable[[list[str]], list[list[float]]]:
    def embed(texts: list[str]) -> list[list[float]]:
        calls.append(len(texts))
        return [[0.1] * 768 for _ in texts]

    return embed


async def test_index_only_changed_chunks(session: AsyncSession, tmp_path: Path) -> None:
    (tmp_path / "lease").mkdir()
    a = tmp_path / "lease" / "a.md"
    a.write_text(DOC.format(title="A", summary="첫 요지"), encoding="utf-8")
    (tmp_path / "index.md").write_text("목차는 색인하지 않는다", encoding="utf-8")
    calls: list[int] = []

    r = await index_knowledge(session, tmp_path, fake_embed(calls))
    assert (r.docs, r.chunks, r.embedded) == (1, 2, 2)

    r = await index_knowledge(session, tmp_path, fake_embed(calls))
    assert r.embedded == 0 and calls == [2]  # 그대로면 다시 임베딩하지 않음

    a.write_text(DOC.format(title="A", summary="고친 요지"), encoding="utf-8")
    r = await index_knowledge(session, tmp_path, fake_embed(calls))
    assert r.embedded == 1  # 바뀐 조각(요지)만

    a.write_text(
        DOC.format(title="A", summary="고친 요지").replace("status: draft", "status: stable"),
        encoding="utf-8",
    )
    r = await index_knowledge(session, tmp_path, fake_embed(calls))
    assert r.embedded == 0
    status = await session.scalar(
        select(KnowledgeChunk.status).where(KnowledgeChunk.doc_path == "lease/a.md").limit(1)
    )
    assert status == "stable"  # 머리말만 바뀌면 메타만 고침

    a.unlink()
    r = await index_knowledge(session, tmp_path, fake_embed(calls))
    assert r.deleted == 2
    assert await session.scalar(select(func.count()).select_from(KnowledgeChunk)) == 0
