"""챗봇 지식 조각(ADR-0004): knowledge/ 번들(OKF)의 문서를 조각내 임베딩과 함께 저장한다.

- 원본은 언제나 knowledge/의 Markdown 파일이다. 이 테이블은 검색용 사본이라 언제든 다시 만들 수 있다(색인 명령).
- 챗봇은 status가 stable이고 사람 확인(human_verified)이 있는 조각만 답변 근거로 쓴다.
- 임베딩: Gemini gemini-embedding-001, 768차원(출력 차원을 줄여 저장·검색 비용을 낮춤).
"""

from datetime import date, datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import Boolean, Date, DateTime, Index, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

EMBEDDING_DIM = 768


class KnowledgeChunk(Base):
    __tablename__ = "knowledge_chunks"
    __table_args__ = (
        UniqueConstraint("doc_path", "chunk_index", name="uq_knowledge_chunks_doc_chunk"),
        Index(
            "ix_knowledge_chunks_embedding",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    doc_path: Mapped[str] = mapped_column(
        String(200)
    )  # knowledge/ 아래 경로(예: lease/lease-07-rent-increase.md)
    chunk_index: Mapped[int] = mapped_column(Integer)
    doc_type: Mapped[str] = mapped_column(String(40))  # OKF type(Statute, Regulation …)
    title: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(20))  # draft | stable | deprecated
    human_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    effective_from: Mapped[date | None] = mapped_column(Date)
    effective_to: Mapped[date | None] = mapped_column(Date)
    stale_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    content: Mapped[str] = mapped_column(Text)  # 조각 본문(제목·출처 각주 포함)
    content_hash: Mapped[str] = mapped_column(String(64))  # 바뀐 조각만 다시 임베딩하려고
    embedding: Mapped[list[float]] = mapped_column(Vector(EMBEDDING_DIM))
    indexed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
