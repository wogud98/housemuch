"""재리 옷장(specs/002, 규칙은 domain/wardrobe.py). 무엇이 나올지·횟수·대기는 서버가 정한다(화면 값을 믿지 않음)."""

import random
from collections.abc import Callable
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import KST
from app.core.errors import ConflictError, NotFoundError, TooManyError
from app.domain.wardrobe import ALL_HATS, DRAW_HATS, WELCOME_HAT, draw, odds, open_state
from app.repositories import wardrobe as repo
from app.schemas.wardrobe import ChestOut, HatItem, WardrobeOut


class AllCollectedError(ConflictError):
    default_detail = "모자를 다 모았어요."


class NoOpensLeftError(TooManyError):
    default_detail = "오늘은 상자를 다 열었어요. 내일 다시 찾아봐요."


class ChestCooldownError(TooManyError):
    default_detail = "상자는 10분에 한 번 열 수 있어요."


class WelcomeTakenError(ConflictError):
    default_detail = "첫 로그인 선물은 이미 받았어요."


class HatNotOwnedError(NotFoundError):
    default_detail = "아직 없는 모자예요."


async def _out(session: AsyncSession, user_id: int, now: datetime) -> WardrobeOut:
    w = await repo.get(session, user_id)
    have = await repo.owned(session, user_id)
    state = open_state(w.opens_day, w.opens_today, w.last_open_at, now, now.astimezone(KST).date())
    return WardrobeOut(
        hats=[
            HatItem(
                key=k,
                tier=str(DRAW_HATS[k]) if k in DRAW_HATS else "special",
                owned=k in have,
                obtained_at=have.get(k),
            )
            for k in ALL_HATS
        ],
        equipped=w.equipped,
        opens_left=state.opens_left,
        next_open_at=state.next_open_at,
        odds=odds(set(have), first=w.chests_opened == 0),
        welcome_pending=w.welcome_at is None,
    )


async def get_wardrobe(session: AsyncSession, user_id: int, now: datetime) -> WardrobeOut:
    out = await _out(session, user_id, now)
    await session.commit()  # 처음이면 옷장 줄을 만든다
    return out


async def open_chest(
    session: AsyncSession,
    user_id: int,
    now: datetime,
    rand: Callable[[], float] = random.random,
) -> ChestOut:
    w = await repo.get(session, user_id, lock=True)  # 두 번 빨리 눌러도 한 번만
    have = set(await repo.owned(session, user_id))
    if not odds(have, first=w.chests_opened == 0):
        raise AllCollectedError
    today = now.astimezone(KST).date()
    state = open_state(w.opens_day, w.opens_today, w.last_open_at, now, today)
    if state.opens_left == 0:
        raise NoOpensLeftError
    if state.next_open_at is not None:
        raise ChestCooldownError
    hat = draw(have, first=w.chests_opened == 0, r_tier=rand(), r_hat=rand())
    w.opens_today = (w.opens_today if w.opens_day == today else 0) + 1
    w.opens_day = today
    w.last_open_at = now
    w.chests_opened += 1
    if hat is not None:
        await repo.add(session, user_id, hat, now)
    await session.flush()
    out = await _out(session, user_id, now)
    await session.commit()
    return ChestOut(hat=hat, tier=str(DRAW_HATS[hat]) if hat else None, wardrobe=out)


async def claim_welcome(session: AsyncSession, user_id: int, now: datetime) -> ChestOut:
    """첫 로그인 보상: 수박 모자(계정마다 한 번)."""
    w = await repo.get(session, user_id, lock=True)
    if w.welcome_at is not None:
        raise WelcomeTakenError
    w.welcome_at = now
    await repo.add(session, user_id, WELCOME_HAT, now)
    await session.flush()
    out = await _out(session, user_id, now)
    await session.commit()
    return ChestOut(hat=WELCOME_HAT, tier="special", wardrobe=out)


async def equip(session: AsyncSession, user_id: int, key: str | None, now: datetime) -> WardrobeOut:
    w = await repo.get(session, user_id, lock=True)
    if key is not None and key not in await repo.owned(session, user_id):
        raise HatNotOwnedError
    w.equipped = key
    await session.flush()
    out = await _out(session, user_id, now)
    await session.commit()
    return out
