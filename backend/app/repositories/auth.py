"""로그인 계정·세션 저장(ADR-0006)."""

from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth import AuthIdentity, Session, User


async def find_or_create_user(
    session: AsyncSession, provider: str, provider_user_id: str, nickname: str
) -> User:
    user = await session.scalar(
        select(User)
        .join(AuthIdentity, AuthIdentity.user_id == User.id)
        .where(AuthIdentity.provider == provider, AuthIdentity.provider_user_id == provider_user_id)
    )
    if user is not None:
        return user
    user = User(nickname=nickname)
    session.add(user)
    await session.flush()
    session.add(AuthIdentity(user_id=user.id, provider=provider, provider_user_id=provider_user_id))
    await session.flush()
    return user


async def create_session(
    session: AsyncSession, token_hash: str, user_id: int, expires_at: datetime
) -> None:
    session.add(Session(token_hash=token_hash, user_id=user_id, expires_at=expires_at))
    await session.flush()


async def user_by_session(session: AsyncSession, token_hash: str, now: datetime) -> User | None:
    return await session.scalar(
        select(User)
        .join(Session, Session.user_id == User.id)
        .where(Session.token_hash == token_hash, Session.expires_at > now)
    )


async def provider_of(session: AsyncSession, user_id: int) -> str | None:
    return await session.scalar(
        select(AuthIdentity.provider).where(AuthIdentity.user_id == user_id).limit(1)
    )


async def delete_session(session: AsyncSession, token_hash: str) -> None:
    await session.execute(delete(Session).where(Session.token_hash == token_hash))


async def delete_user(session: AsyncSession, user_id: int) -> None:
    await session.execute(delete(User).where(User.id == user_id))  # 계정·세션은 CASCADE


async def delete_expired_sessions(session: AsyncSession, now: datetime) -> int:
    """만료된 로그인 세션을 지운다(로그아웃 없이 떠난 사용자의 세션이 쌓이지 않게) → 지운 수."""
    result = await session.execute(
        delete(Session).where(Session.expires_at <= now).returning(Session.token_hash)
    )
    return len(result.all())
