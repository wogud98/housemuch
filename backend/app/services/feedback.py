"""의견 보내기(사용자 요청 2026-11-26): 저장한 뒤 운영자 메일로 보낸다.

- 먼저 DB에 저장한다(메일이 실패해도 의견은 남고, `resend-feedback` 명령으로 다시 보낸다).
- 서비스 전체 하루 상한(feedback_total_daily_limit)으로 스팸·메일 폭주를 막는다. IP별 분당 제한은 미들웨어(domain/rate_limit).
- 메일 설정(SMTP·받는 주소)이 없으면 저장만 한다(로컬 개발).
"""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.smtp_mail import MailError, send_mail
from app.core.config import Settings, get_settings
from app.domain.feedback import FeedbackDraft, build_email, clean
from app.models.auth import User
from app.repositories import feedback as repo
from app.services.chat import KV

logger = logging.getLogger(__name__)
KST = timezone(timedelta(hours=9))
# 메일 서버가 늦어도 사용자를 오래 기다리게 하지 않는다(실패하면 나중에 다시 보냄)
SEND_TIMEOUT_S = 10
RETENTION_DAYS = 365  # 처리방침: 받은 의견은 1년 뒤 지운다(탈퇴한 회원의 의견은 바로)

Mailer = Callable[[EmailMessage], Awaitable[None]]


class FeedbackLimitError(Exception):
    pass


def mailer_from_settings(settings: Settings | None = None) -> Mailer | None:
    """설정에서 메일 보내는 함수를 만든다. 하나라도 비었으면 None(저장만)."""
    s = settings or get_settings()
    if not (
        s.smtp_host
        and s.smtp_user
        and s.smtp_password
        and s.feedback_to_email
        and s.feedback_from_email
    ):
        return None
    host, port = s.smtp_host, s.smtp_port
    user, password = s.smtp_user.get_secret_value(), s.smtp_password.get_secret_value()

    async def send(msg: EmailMessage) -> None:
        await send_mail(host, port, user, password, msg)

    return send


def _email(
    feedback_id: int,
    received_at: datetime,
    draft: FeedbackDraft,
    nickname: str | None,
    settings: Settings,
) -> EmailMessage:
    to_addr = settings.feedback_to_email.get_secret_value() if settings.feedback_to_email else ""
    return build_email(
        draft,
        feedback_id=feedback_id,
        nickname=nickname,
        received_at=received_at,
        to_addr=to_addr,
        from_addr=settings.feedback_from_email or "",
    )


async def _deliver(
    session: AsyncSession, mailer: Mailer, feedback_id: int, msg: EmailMessage
) -> bool:
    try:
        await asyncio.wait_for(mailer(msg), SEND_TIMEOUT_S)
    except (MailError, TimeoutError) as e:
        logger.warning("의견 #%d 메일 실패(저장은 됨): %s", feedback_id, type(e).__name__)
        return False
    await repo.mark_emailed(session, feedback_id)
    await session.commit()
    return True


async def submit(
    session: AsyncSession,
    kv: KV,
    *,
    user: User | None,
    message: str,
    contact: str | None,
    page: str | None,
    mailer: Mailer | None,
) -> None:
    draft = clean(message, contact, page)  # 짧거나 길면 FeedbackInvalidError
    settings = get_settings()
    key = f"feedback:total:{datetime.now(KST):%Y%m%d}"
    used = int(await kv.incr(key))
    if used == 1:
        await kv.expire(key, 2 * 24 * 3600)
    if used > settings.feedback_total_daily_limit:
        raise FeedbackLimitError
    nickname = user.nickname if user else None
    row = await repo.insert(
        session,
        user_id=user.id if user else None,
        message=draft.message,
        contact=draft.contact,
        page=draft.page,
    )
    feedback_id, received_at = (
        row.id,
        row.created_at,
    )  # 저장(commit) 뒤에는 객체 값을 다시 읽지 않게 미리
    await session.commit()
    if mailer is not None:
        msg = _email(feedback_id, received_at, draft, nickname, settings)
        await _deliver(session, mailer, feedback_id, msg)


async def resend_pending(session: AsyncSession, mailer: Mailer) -> tuple[int, int]:
    """메일을 아직 못 보낸 의견을 다시 보낸다 → (보냄, 실패)."""
    settings = get_settings()
    pending = [
        (r.id, r.created_at, r.user_id, FeedbackDraft(r.message, r.contact, r.page))
        for r in await repo.not_emailed(session)
    ]
    sent = failed = 0
    for feedback_id, received_at, user_id, draft in pending:
        user = await session.get(User, user_id) if user_id is not None else None
        nickname = user.nickname if user else None
        msg = _email(feedback_id, received_at, draft, nickname, settings)
        if await _deliver(session, mailer, feedback_id, msg):
            sent += 1
        else:
            failed += 1
    return sent, failed


async def purge_old(session: AsyncSession, now: datetime) -> int:
    """보관 기간(1년)이 지난 의견을 지운다. 매일 새벽 정기 작업(workers/main)이 부른다."""
    n = await repo.delete_older_than(session, now - timedelta(days=RETENTION_DAYS))
    await session.commit()
    return n
