"""지식 번들 색인: knowledge/*.md → 조각 → 임베딩 → knowledge_chunks(ADR-0004).

- 내용(해시)이 바뀐 조각만 다시 임베딩한다(무료 한도 절약). 머리말만 바뀌면 메타만 고친다.
- 번들에서 사라진 조각은 지운다. index.md·log.md·README·_templates는 색인하지 않는다.
- 임베딩 함수는 주입할 수 있다(테스트는 가짜, 실제는 app.ai.provider.embed_documents).
"""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.knowledge import KnowledgeDoc, chunk_doc, parse_doc
from app.repositories import knowledge as repo

logger = logging.getLogger(__name__)

Embedder = Callable[[list[str]], list[list[float]]]
_SKIP = {"index.md", "log.md", "README.md"}


@dataclass
class IndexResult:
    docs: int = 0
    chunks: int = 0
    embedded: int = 0
    deleted: int = 0


def knowledge_root() -> Path:
    here = Path(__file__).resolve()
    for root in (here.parents[2], here.parents[3]):
        if (root / "knowledge").is_dir():
            return root / "knowledge"
    raise FileNotFoundError("knowledge/ 폴더를 찾지 못했습니다")


def load_docs(root: Path) -> list[KnowledgeDoc]:
    """번들의 문서를 읽는다(색인하지 않는 목차·기록·양식은 뺀다). 작은 파일 몇 개라 동기로 읽는다."""
    docs: list[KnowledgeDoc] = []
    for path in sorted(root.rglob("*.md")):
        rel = path.relative_to(root).as_posix()
        if path.name in _SKIP or rel.startswith("_templates/"):
            continue
        docs.append(parse_doc(rel, path.read_text(encoding="utf-8")))
    return docs


async def index_knowledge(session: AsyncSession, root: Path, embed: Embedder) -> IndexResult:
    result = IndexResult()
    old = await repo.existing_hashes(session)
    keep: set[tuple[str, int]] = set()
    pending: list[dict[str, object]] = []
    for doc in load_docs(root):
        rel = doc.path
        meta = {
            "doc_type": doc.doc_type,
            "title": doc.title[:200],
            "status": doc.status,
            "human_verified": doc.human_verified,
            "effective_from": doc.effective_from,
            "effective_to": doc.effective_to,
            "stale_after": doc.stale_after,
        }
        result.docs += 1
        changed = False
        for c in chunk_doc(doc):
            keep.add((rel, c.index))
            result.chunks += 1
            if old.get((rel, c.index)) != c.content_hash:
                changed = True
                pending.append(
                    {
                        "doc_path": rel,
                        "chunk_index": c.index,
                        "content": c.content,
                        "content_hash": c.content_hash,
                        **meta,
                    }
                )
        if not changed:
            await repo.update_meta(session, rel, meta)
    if pending:
        vectors = embed([str(p["content"]) for p in pending])
        for p, v in zip(pending, vectors, strict=True):
            p["embedding"] = v
        await repo.upsert_chunks(session, pending)
        result.embedded = len(pending)
    result.deleted = await repo.delete_except(session, keep)
    await session.commit()
    logger.info(
        "지식 색인: 문서 %d, 조각 %d, 새로 임베딩 %d, 지움 %d",
        result.docs,
        result.chunks,
        result.embedded,
        result.deleted,
    )
    return result
