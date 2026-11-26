"""상담 품질 기록 저장소(app/models/chat_log.py)."""

from datetime import datetime

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.chat_log import ChatEvent, ChatRating


async def add_event(
    session: AsyncSession, *, category: str | None, kind: str, ms: int, calc: bool
) -> None:
    session.add(ChatEvent(category=category, kind=kind, ms=ms, calc=calc))


async def upsert_rating(
    session: AsyncSession,
    *,
    user_id: int,
    conversation_id: str,
    turn: int,
    rating: int,
    category: str | None,
    kind: str,
    question: str,
    answer: str,
    reason: str | None,
) -> None:
    """같은 답에 다시 누르면 바꾼다(👍 → 👎 등)."""
    stmt = insert(ChatRating).values(
        user_id=user_id,
        conversation_id=conversation_id,
        turn=turn,
        rating=rating,
        category=category,
        kind=kind,
        question=question,
        answer=answer,
        reason=reason,
    )
    stmt = stmt.on_conflict_do_update(
        constraint="uq_chat_ratings_turn",
        set_={
            "rating": stmt.excluded.rating,
            "reason": stmt.excluded.reason,
            "created_at": func.now(),
        },
    )
    await session.execute(stmt)


async def delete_older_than(session: AsyncSession, cutoff: datetime) -> tuple[int, int]:
    """(지운 평가, 지운 이용 기록)."""
    r = await session.execute(
        delete(ChatRating).where(ChatRating.created_at < cutoff).returning(ChatRating.id)
    )
    e = await session.execute(
        delete(ChatEvent).where(ChatEvent.created_at < cutoff).returning(ChatEvent.id)
    )
    return len(r.all()), len(e.all())


async def event_stats(
    session: AsyncSession, since: datetime
) -> list[tuple[str | None, str, int, float]]:
    """(분류, 종류, 건수, 평균 ms) — 이용 통계 보기용."""
    stmt = (
        select(ChatEvent.category, ChatEvent.kind, func.count(), func.avg(ChatEvent.ms))
        .where(ChatEvent.created_at >= since)
        .group_by(ChatEvent.category, ChatEvent.kind)
        .order_by(func.count().desc())
    )
    return [(c, k, int(n), float(ms or 0)) for c, k, n, ms in (await session.execute(stmt)).all()]


async def rating_stats(session: AsyncSession, since: datetime) -> list[tuple[str | None, int, int]]:
    """(분류, 👍 수, 👎 수)."""
    up = func.count().filter(ChatRating.rating > 0)
    down = func.count().filter(ChatRating.rating < 0)
    stmt = (
        select(ChatRating.category, up, down)
        .where(ChatRating.created_at >= since)
        .group_by(ChatRating.category)
    )
    return [(c, int(u), int(d)) for c, u, d in (await session.execute(stmt)).all()]


async def recent_downvotes(
    session: AsyncSession, since: datetime, limit: int = 20
) -> list[ChatRating]:
    stmt = (
        select(ChatRating)
        .where(ChatRating.created_at >= since, ChatRating.rating < 0)
        .order_by(ChatRating.created_at.desc())
        .limit(limit)
    )
    return list((await session.scalars(stmt)).all())
