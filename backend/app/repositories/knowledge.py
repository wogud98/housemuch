"""knowledge_chunks 저장·조회."""

from collections.abc import Sequence
from datetime import date
from typing import Any

from sqlalchemy import delete, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.knowledge import KnowledgeChunk


async def existing_hashes(session: AsyncSession) -> dict[tuple[str, int], str]:
    rows = await session.execute(
        select(KnowledgeChunk.doc_path, KnowledgeChunk.chunk_index, KnowledgeChunk.content_hash)
    )
    return {(p, i): h for p, i, h in rows.all()}


async def upsert_chunks(session: AsyncSession, rows: Sequence[dict[str, Any]]) -> None:
    if not rows:
        return
    stmt = insert(KnowledgeChunk).values(list(rows))
    cols = {c: stmt.excluded[c] for c in rows[0] if c not in ("doc_path", "chunk_index")}
    await session.execute(
        stmt.on_conflict_do_update(constraint="uq_knowledge_chunks_doc_chunk", set_=cols)
    )


async def update_meta(session: AsyncSession, doc_path: str, meta: dict[str, Any]) -> None:
    """내용은 그대로이고 머리말(상태·확인 등)만 바뀐 문서: 임베딩은 두고 메타만 고친다."""
    await session.execute(
        update(KnowledgeChunk).where(KnowledgeChunk.doc_path == doc_path).values(**meta)
    )


async def delete_except(session: AsyncSession, keep: set[tuple[str, int]]) -> int:
    """지금 번들에 없는 조각(지운 문서·줄어든 조각)을 지운다."""
    rows = (
        await session.execute(
            select(KnowledgeChunk.id, KnowledgeChunk.doc_path, KnowledgeChunk.chunk_index)
        )
    ).all()
    gone = [i for i, p, n in rows if (p, n) not in keep]
    if gone:
        await session.execute(delete(KnowledgeChunk).where(KnowledgeChunk.id.in_(gone)))
    return len(gone)


async def search_evidence(
    session: AsyncSession, embedding: list[float], on: date, k: int = 4, max_distance: float = 0.6
) -> list[tuple[str, str, str]]:
    """근거로 쓸 수 있는 조각(stable + 사람 확인 + 시행 기간 안)만, 코사인 거리 가까운 순. (제목, 경로, 내용)"""
    dist = KnowledgeChunk.embedding.cosine_distance(embedding)
    stmt = (
        select(KnowledgeChunk.title, KnowledgeChunk.doc_path, KnowledgeChunk.content)
        .where(
            KnowledgeChunk.status == "stable",
            KnowledgeChunk.human_verified.is_(True),
            or_(KnowledgeChunk.effective_from.is_(None), KnowledgeChunk.effective_from <= on),
            or_(KnowledgeChunk.effective_to.is_(None), KnowledgeChunk.effective_to >= on),
            dist <= max_distance,
        )
        .order_by(dist)
        .limit(k)
    )
    return [(t, p, c) for t, p, c in (await session.execute(stmt)).all()]
