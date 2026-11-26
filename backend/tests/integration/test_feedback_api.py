"""의견 보내기(POST /feedback): 저장만 하고, 매일 아침 정리 메일 한 통. 스팸 방지(IP당 하루 5번·전체 상한), 보관 기간."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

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
async def client(session: AsyncSession) -> AsyncIterator[AsyncClient]:
    app = create_app(Settings())
    kv = MemKV()

    async def s_override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = s_override
    app.dependency_overrides[redis_dep] = lambda: kv
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def _count(session: AsyncSession) -> int:
    return int(await session.scalar(select(func.count()).select_from(Feedback)) or 0)


async def test_feedback_is_saved_then_sent_as_one_morning_digest(
    client: AsyncClient, session: AsyncSession
) -> None:
    user = await auth_repo.find_or_create_user(session, "kakao", "fb-1", "재리팬")
    uid = user.id
    await auth_svc.give_consent(session, user)
    token = new_session_token()
    await auth_repo.create_session(
        session, token_hash(token), uid, datetime.now(UTC) + timedelta(days=1)
    )
    r1 = await client.post(
        "/feedback",
        json={"message": "지도 색을 더 고르고 싶어요", "page": "시세 · apartment · 지도"},
        headers=CSRF,
    )
    assert r1.status_code == 200 and r1.json() == {"received": True}
    client.cookies.set("hm_session", token)
    await client.post("/feedback", json={"message": "즐겨찾기 정말 편해요"}, headers=CSRF)
    assert await _count(session) == 2  # 보내는 순간에는 저장만
    outbox = Outbox()
    assert await svc.send_digest(session, outbox, datetime.now(UTC)) == 2
    assert len(outbox.sent) == 1  # 한 통으로
    body = outbox.sent[0].get_content()
    assert "재리팬" in body and "비회원" in body and "즐겨찾기 정말 편해요" in body
    assert await svc.send_digest(session, outbox, datetime.now(UTC)) == 0  # 보낸 것은 다시 안 감
    assert len(outbox.sent) == 1


async def test_failed_digest_is_retried_next_time(
    client: AsyncClient, session: AsyncSession
) -> None:
    await client.post("/feedback", json={"message": "메일이 실패해도 남아야 해요"}, headers=CSRF)
    assert await svc.send_digest(session, Outbox(fail=True), datetime.now(UTC)) == 0
    assert await session.scalar(select(func.count()).where(Feedback.emailed_at.is_(None))) == 1
    assert await svc.send_digest(session, Outbox(), datetime.now(UTC)) == 1


async def test_spam_limits_and_validation(
    client: AsyncClient, session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert (await client.post("/feedback", json={"message": "CSRF 헤더 없음"})).status_code == 403
    short = await client.post("/feedback", json={"message": "짧음"}, headers=CSRF)
    assert short.status_code == 422 and "5자" in short.json()["detail"]
    # 같은 사람(IP)은 하루 5번까지
    for n in range(5):
        r = await client.post("/feedback", json={"message": f"{n}번째 의견입니다"}, headers=CSRF)
        assert r.status_code == 200
    sixth = await client.post("/feedback", json={"message": "여섯 번째 의견입니다"}, headers=CSRF)
    assert sixth.status_code == 429 and "하루 5번" in sixth.json()["detail"]
    assert await _count(session) == 5


async def test_service_wide_daily_cap(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "feedback_total_daily_limit", 1)
    assert (
        await client.post("/feedback", json={"message": "첫 번째 의견입니다"}, headers=CSRF)
    ).status_code == 200
    over = await client.post("/feedback", json={"message": "두 번째 의견입니다"}, headers=CSRF)
    assert over.status_code == 429 and "오늘은" in over.json()["detail"]


async def test_member_feedback_removed_with_account(
    client: AsyncClient, session: AsyncSession
) -> None:
    user = await auth_repo.find_or_create_user(session, "google", "fb-2", "떠날사람")
    uid = user.id
    await auth_svc.give_consent(session, user)
    token = new_session_token()
    await auth_repo.create_session(
        session, token_hash(token), uid, datetime.now(UTC) + timedelta(days=1)
    )
    client.cookies.set("hm_session", token)
    await client.post("/feedback", json={"message": "탈퇴하면 지워져야 해요"}, headers=CSRF)
    await client.delete("/auth/account", headers=CSRF)
    assert await _count(session) == 0


async def test_old_feedback_is_purged(session: AsyncSession) -> None:
    """처리방침: 받은 의견은 1년 뒤 지운다."""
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
