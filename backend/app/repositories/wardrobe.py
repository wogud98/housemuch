"""재리 옷장 저장소(app/models/wardrobe.py)."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.wardrobe import Wardrobe, WardrobeItem


async def get(session: AsyncSession, user_id: int, *, lock: bool = False) -> Wardrobe:
    """사용자 옷장 줄(없으면 만든다). lock: 상자 열기처럼 동시에 두 번 오면 안 되는 일(한 줄을 잠근다)."""
    await session.execute(
        insert(Wardrobe).values(user_id=user_id).on_conflict_do_nothing(index_elements=["user_id"])
    )
    stmt = select(Wardrobe).where(Wardrobe.user_id == user_id)
    row = await session.scalar(stmt.with_for_update() if lock else stmt)
    if row is None:  # 바로 위에서 만들었으므로 없을 수 없다(사용자가 동시에 지워진 경우뿐)
        raise LookupError(f"옷장 줄이 없습니다: user {user_id}")
    return row


async def owned(session: AsyncSession, user_id: int) -> dict[str, datetime]:
    rows = await session.execute(
        select(WardrobeItem.hat, WardrobeItem.obtained_at).where(WardrobeItem.user_id == user_id)
    )
    return {h: at for h, at in rows.all()}


async def add(session: AsyncSession, user_id: int, hat: str, now: datetime) -> None:
    await session.execute(
        insert(WardrobeItem)
        .values(user_id=user_id, hat=hat, obtained_at=now)
        .on_conflict_do_nothing(index_elements=["user_id", "hat"])
    )
