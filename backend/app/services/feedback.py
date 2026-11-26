"""의견 보내기(사용자 요청 2026-11-26): 받으면 저장만 하고, 매일 아침 7시에 모아서 정리한 메일 한 통으로 운영자에게.

- 스팸 방지: 접속 IP당 분당 1번(미들웨어)·하루 5번(여기, IP는 해시로만), 서비스 전체 하루 feedback_total_daily_limit.
- 메일 설정(SMTP·받는 주소)이 없으면 보내지 않고 쌓아 둔다(설정 뒤 send-feedback-digest로 보냄).
- 받은 지 1년 지난 의견은 지운다(처리방침). 탈퇴하면 그 회원의 의견은 바로(CASCADE).
"""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.smtp_mail import MailError, send_mail
from app.core.config import Settings, get_settings
from app.domain.feedback import DAILY_PER_IP, DigestItem, FeedbackDraft, build_digest, clean
from app.domain.quota import ip_hash
from app.models.auth import User
from app.repositories import feedback as repo
from app.services.chat import KV

logger = logging.getLogger(__name__)
KST = timezone(timedelta(hours=9))
SEND_TIMEOUT_S = 30
RETENTION_DAYS = 365  # 처리방침: 받은 의견은 1년 뒤 지운다(탈퇴한 회원의 의견은 바로)

Mailer = Callable[[EmailMessage], Awaitable[None]]


class FeedbackLimitError(Exception):
    """하루 횟수를 넘음. per_ip=True면 이 사람의 하루 5번, 아니면 서비스 전체 상한."""

    def __init__(self, per_ip: bool) -> None:
        super().__init__()
        self.per_ip = per_ip


def mailer_from_settings(settings: Settings | None = None) -> Mailer | None:
    """설정에서 메일 보내는 함수를 만든다. 하나라도 비었으면 None(쌓아 두기만)."""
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


async def _count(kv: KV, key: str) -> int:
    used = int(await kv.incr(key))
    if used == 1:
        await kv.expire(key, 2 * 24 * 3600)
    return used


async def submit(
    session: AsyncSession,
    kv: KV,
    *,
    user: User | None,
    ip: str,
    message: str,
    contact: str | None,
    page: str | None,
) -> None:
    """검사하고 저장한다(메일은 아침 정리에서). 짧거나 길면 FeedbackInvalidError, 횟수를 넘으면 FeedbackLimitError."""
    draft = clean(message, contact, page)
    settings = get_settings()
    day = f"{datetime.now(KST):%Y%m%d}"
    if await _count(kv, f"feedback:ip:{ip_hash(ip, settings.ip_secret())}:{day}") > DAILY_PER_IP:
        raise FeedbackLimitError(per_ip=True)
    if await _count(kv, f"feedback:total:{day}") > settings.feedback_total_daily_limit:
        raise FeedbackLimitError(per_ip=False)
    await repo.insert(
        session,
        user_id=user.id if user else None,
        message=draft.message,
        contact=draft.contact,
        page=draft.page,
    )
    await session.commit()


async def send_digest(session: AsyncSession, mailer: Mailer, now: datetime) -> int:
    """아직 안 보낸 의견을 모아 정리 메일 한 통으로 보내고 보낸 것으로 표시한다 → 보낸 건수(없으면 메일 없이 0).
    메일이 실패하면 표시하지 않아 다음 아침에 함께 다시 간다."""
    settings = get_settings()
    rows = await repo.not_emailed(session, limit=500)
    if not rows:
        return 0
    items: list[DigestItem] = []
    for r in rows:
        member = await session.get(User, r.user_id) if r.user_id is not None else None
        items.append(
            DigestItem(
                r.id,
                r.created_at,
                member.nickname if member else None,
                FeedbackDraft(r.message, r.contact, r.page),
            )
        )
    to_addr = settings.feedback_to_email.get_secret_value() if settings.feedback_to_email else ""
    msg = build_digest(
        items, day=now, to_addr=to_addr, from_addr=settings.feedback_from_email or "", tz=KST
    )
    try:
        await asyncio.wait_for(mailer(msg), SEND_TIMEOUT_S)
    except (MailError, TimeoutError) as e:
        logger.warning("의견 정리 메일 실패(%d건은 다음에 다시): %s", len(items), type(e).__name__)
        return 0
    await repo.mark_emailed(session, [i.feedback_id for i in items])
    await session.commit()
    return len(items)


async def purge_old(session: AsyncSession, now: datetime) -> int:
    """보관 기간(1년)이 지난 의견을 지운다. 매일 새벽 정기 작업(workers/main)이 부른다."""
    n = await repo.delete_older_than(session, now - timedelta(days=RETENTION_DAYS))
    await session.commit()
    return n
