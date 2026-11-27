"""상담 전 설문 저장소(app/models/consult_profile.py)."""

from datetime import datetime
from typing import Any

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.consult_profile import ConsultProfile


async def get(session: AsyncSession, user_id: int) -> ConsultProfile | None:
    return await session.get(ConsultProfile, user_id)


async def upsert(
    session: AsyncSession,
    user_id: int,
    *,
    situation: dict[str, Any],
    sensitive_enc: str | None,
    amounts_enc: str | None,
    now: datetime,
) -> None:
    values = {
        "situation": situation,
        "sensitive_enc": sensitive_enc,
        "amounts_enc": amounts_enc,
        "confirmed_at": now,
        "last_seen_at": now,
    }
    stmt = insert(ConsultProfile).values(user_id=user_id, **values)
    await session.execute(stmt.on_conflict_do_update(index_elements=["user_id"], set_=values))


async def remove(session: AsyncSession, user_id: int) -> None:
    await session.execute(delete(ConsultProfile).where(ConsultProfile.user_id == user_id))


async def touch(session: AsyncSession, user_id: int, now: datetime) -> None:
    """접속 기록(30일 미접속 삭제 기준). 저장한 설문이 없으면 아무것도 하지 않는다."""
    await session.execute(
        update(ConsultProfile).where(ConsultProfile.user_id == user_id).values(last_seen_at=now)
    )


async def delete_inactive(session: AsyncSession, before: datetime) -> int:
    result = await session.execute(
        delete(ConsultProfile)
        .where(ConsultProfile.last_seen_at < before)
        .returning(ConsultProfile.user_id)
    )
    return len(result.all())


async def exists(session: AsyncSession, user_id: int) -> bool:
    return (
        await session.scalar(
            select(ConsultProfile.user_id).where(ConsultProfile.user_id == user_id)
        )
        is not None
    )
