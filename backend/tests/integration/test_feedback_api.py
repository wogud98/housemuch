"""의견 보내기 API(POST /feedback): 저장 → 메일, 메일 실패해도 저장·나중에 다시 보내기, 하루 상한, 검사."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.feedback import get_mailer
from app.clients.smtp_mail import MailError
from app.core.config import Settings, get_settings
from app.db.redis import redis_dep
from app.db.session import get_session
from app.domain.auth_tokens import new_session_token, token_hash
from app.main import create_app
from app.models import Feedback
from app.repositories import auth as auth_repo
from app.services import auth as auth_svc
from app.services import feedback as svc

CSRF = {"X-Requested-With": "housemuch"}


class MemKV:
    def __init__(self) -> None:
        self.d: dict[str, int] = {}

    async def incr(self, key: str) -> int:
        self.d[key] = self.d.get(key, 0) + 1
        return self.d[key]

    async def expire(self, key: str, seconds: int) -> Any:
        return True


class Outbox:
    def __init__(self, fail: bool = False) -> None:
        self.sent: list[EmailMessage] = []
        self.fail = fail

    async def __call__(self, msg: EmailMessage) -> None:
        if self.fail:
            raise MailError("메일 보내기 실패: ConnectionRefusedError")
        self.sent.append(msg)


@pytest.fixture
def outbox() -> Outbox:
    return Outbox()


@pytest.fixture
async def client(session: AsyncSession, outbox: Outbox) -> AsyncIterator[AsyncClient]:
    app = create_app(Settings())
    kv = MemKV()

    async def s_override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = s_override
    app.dependency_overrides[redis_dep] = lambda: kv
    app.dependency_overrides[get_mailer] = lambda: outbox
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def _count(session: AsyncSession) -> int:
    return int(await session.scalar(select(func.count()).select_from(Feedback)) or 0)


async def test_guest_feedback_is_saved_and_mailed(
    client: AsyncClient, session: AsyncSession, outbox: Outbox
) -> None:
    r = await client.post(
        "/feedback",
        json={"message": "지도 색을 더 고르고 싶어요", "page": "지역: 잠원동"},
        headers=CSRF,
    )
    assert r.status_code == 200 and r.json() == {"received": True}
    row = await session.scalar(select(Feedback))
    assert row is not None and row.emailed_at is not None and row.user_id is None
    assert len(outbox.sent) == 1 and "보낸 사람: 비회원" in outbox.sent[0].get_content()


async def test_member_nickname_goes_into_mail(
    client: AsyncClient, session: AsyncSession, outbox: Outbox
) -> None:
    user = await auth_repo.find_or_create_user(session, "kakao", "fb-1", "재리팬")
    uid = user.id
    await auth_svc.give_consent(session, user)
    token = new_session_token()
    await auth_repo.create_session(
        session, token_hash(token), uid, datetime.now(UTC) + timedelta(days=1)
    )
    client.cookies.set("hm_session", token)
    await client.post("/feedback", json={"message": "즐겨찾기 정말 편해요"}, headers=CSRF)
    assert "보낸 사람: 재리팬" in outbox.sent[0].get_content()
    # 탈퇴하면 그 사람의 의견도 지운다(처리방침)
    await client.delete("/auth/account", headers=CSRF)
    assert await _count(session) == 0


async def test_mail_failure_keeps_feedback_then_resend(
    client: AsyncClient, session: AsyncSession, outbox: Outbox
) -> None:
    outbox.fail = True
    r = await client.post(
        "/feedback", json={"message": "메일이 실패해도 남아야 해요"}, headers=CSRF
    )
    assert r.status_code == 200  # 사용자에게는 받았다고 한다(저장됨)
    row = await session.scalar(select(Feedback))
    assert row is not None and row.emailed_at is None
    outbox.fail = False
    assert await svc.resend_pending(session, outbox) == (1, 0)
    assert await session.scalar(select(func.count()).where(Feedback.emailed_at.is_(None))) == 0


async def test_validation_csrf_and_daily_limit(
    client: AsyncClient, session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert (await client.post("/feedback", json={"message": "CSRF 헤더 없음"})).status_code == 403
    short = await client.post("/feedback", json={"message": "짧음"}, headers=CSRF)
    assert short.status_code == 422 and "5자" in short.json()["detail"]
    monkeypatch.setattr(get_settings(), "feedback_total_daily_limit", 1)
    assert (
        await client.post("/feedback", json={"message": "첫 번째 의견입니다"}, headers=CSRF)
    ).status_code == 200
    over = await client.post("/feedback", json={"message": "두 번째 의견입니다"}, headers=CSRF)
    assert over.status_code == 429
    assert await _count(session) == 1


async def test_old_feedback_is_purged(session: AsyncSession) -> None:
    """처리방침: 받은 의견은 1년 뒤 지운다."""
    from sqlalchemy import update

    session.add_all([Feedback(message="오래된 의견입니다"), Feedback(message="최근 의견입니다")])
    await session.flush()
    old_id = await session.scalar(
        select(Feedback.id).where(Feedback.message == "오래된 의견입니다")
    )
    await session.execute(
        update(Feedback)
        .where(Feedback.id == old_id)
        .values(created_at=datetime.now(UTC) - timedelta(days=400))
    )
    assert await svc.purge_old(session, datetime.now(UTC)) == 1
    assert await session.scalar(select(Feedback.message)) == "최근 의견입니다"
