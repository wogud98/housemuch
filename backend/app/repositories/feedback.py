"""받은 의견 저장소(app/models/feedback.py)."""

from datetime import UTC, datetime

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.feedback import Feedback


async def insert(
    session: AsyncSession,
    *,
    user_id: int | None,
    message: str,
    contact: str | None,
    page: str | None,
) -> Feedback:
    row = Feedback(user_id=user_id, message=message, contact=contact, page=page)
    session.add(row)
    await session.flush()
    await session.refresh(row)
    return row


async def mark_emailed(session: AsyncSession, feedback_id: int) -> None:
    await session.execute(
        update(Feedback).where(Feedback.id == feedback_id).values(emailed_at=datetime.now(UTC))
    )


async def not_emailed(session: AsyncSession, limit: int = 50) -> list[Feedback]:
    """메일을 아직 못 보낸 의견(오래된 것부터). 메일 설정 뒤 다시 보내기용."""
    stmt = select(Feedback).where(Feedback.emailed_at.is_(None)).order_by(Feedback.id).limit(limit)
    return list((await session.scalars(stmt)).all())


async def delete_older_than(session: AsyncSession, cutoff: datetime) -> int:
    """받은 지 오래된 의견을 지운다(처리방침의 보관 기간). 지운 수."""
    result = await session.execute(
        delete(Feedback).where(Feedback.created_at < cutoff).returning(Feedback.id)
    )
    return len(result.all())
