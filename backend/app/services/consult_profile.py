"""상담 전 설문 "내 상황"(specs/003 6-1, 사용자 결정 2026-11-27).

- 저장은 동의한 사람만: save_situation이 false면 아무것도 남기지 않는다(있던 것도 지움). 그때는 화면이 로그인 중에만 들고 있다.
- 민감정보(장애·다문화)는 별도 동의(save_sensitive) 때만, 자산·소득은 동의(save_amounts) 때만 암호화해 저장.
- 확인한 지 RECHECK_DAYS가 지나면 다시 확인(needs_recheck). 30일 미접속이면 삭제(services/retention).
"""

from datetime import datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import CryptoUnavailable, decrypt_json, encrypt_json
from app.core.errors import ConflictError
from app.repositories import consult_profile as repo
from app.schemas.consult_profile import (
    ConsultAmounts,
    ConsultProfileIn,
    ConsultProfileOut,
    ConsultSensitive,
    ConsultSituation,
)
from app.services.retention import CONSULT_PROFILE_INACTIVE_DAYS

RECHECK_DAYS = 90


class AmountsSavingUnavailable(ConflictError):
    default_detail = "지금은 자산·소득을 저장할 수 없어요. 저장하지 않고 로그인 중에만 써 주세요."


def _key() -> str | None:
    k = get_settings().profile_enc_key
    return k.get_secret_value() if k else None


def _empty() -> ConsultProfileOut:
    return ConsultProfileOut(
        saved=False,
        situation=None,
        sensitive=None,
        amounts=None,
        confirmed_at=None,
        needs_recheck=False,
        amounts_saving_available=_key() is not None,
        recheck_days=RECHECK_DAYS,
        inactive_delete_days=CONSULT_PROFILE_INACTIVE_DAYS,
    )


async def get_profile(session: AsyncSession, user_id: int, now: datetime) -> ConsultProfileOut:
    """저장된 설문(없으면 saved=false). 읽는 것도 접속이므로 마지막 접속 시각을 새로 한다."""
    row = await repo.get(session, user_id)
    if row is None:
        return _empty()
    # 커밋하면 행이 만료되므로 값을 먼저 꺼낸다(만료된 값을 다시 읽으면 비동기 세션에서 MissingGreenlet)
    situation, sensitive = row.situation, row.sensitive
    amounts_enc, confirmed_at = row.amounts_enc, row.confirmed_at
    await repo.touch(session, user_id, now)
    await session.commit()
    amounts = None
    if amounts_enc:
        raw = decrypt_json(amounts_enc, _key()) if _key() else None
        amounts = ConsultAmounts.model_validate(raw) if raw is not None else None
    return ConsultProfileOut(
        saved=True,
        situation=ConsultSituation.model_validate(situation),
        sensitive=ConsultSensitive.model_validate(sensitive) if sensitive is not None else None,
        amounts=amounts,
        confirmed_at=confirmed_at,
        needs_recheck=now - confirmed_at > timedelta(days=RECHECK_DAYS),
        amounts_saving_available=_key() is not None,
        recheck_days=RECHECK_DAYS,
        inactive_delete_days=CONSULT_PROFILE_INACTIVE_DAYS,
    )


async def save_profile(
    session: AsyncSession, user_id: int, body: ConsultProfileIn, now: datetime
) -> ConsultProfileOut:
    if not body.save_situation:
        # 저장에 동의하지 않음: 서버에는 아무것도 남기지 않는다
        await repo.remove(session, user_id)
        await session.commit()
        return _empty()
    amounts_enc = None
    if body.save_amounts:
        try:
            amounts_enc = encrypt_json(body.amounts.model_dump(), _key())
        except CryptoUnavailable as e:
            raise AmountsSavingUnavailable from e
    await repo.upsert(
        session,
        user_id,
        situation=body.situation.model_dump(mode="json"),
        sensitive=body.sensitive.model_dump() if body.save_sensitive else None,
        amounts_enc=amounts_enc,
        now=now,
    )
    await session.commit()
    return await get_profile(session, user_id, now)


async def delete_profile(session: AsyncSession, user_id: int) -> None:
    await repo.remove(session, user_id)
    await session.commit()


async def touch(session: AsyncSession, user_id: int, now: datetime) -> None:
    """접속할 때마다(로그인 확인) 마지막 접속을 새로: 30일 미접속 삭제의 기준."""
    await repo.touch(session, user_id, now)
    await session.commit()
