"""상담 전 설문 API (/me/consult-profile): 동의한 항목만 저장, 자산·소득은 암호화, 90일 재확인, 30일 미접속 삭제."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import new_key
from app.db.session import get_session
from app.domain.auth_tokens import new_session_token, token_hash
from app.main import create_app
from app.models import ConsultProfile
from app.repositories import auth as auth_repo
from app.services import auth as auth_svc
from app.services import consult_profile as svc
from app.services.retention import purge_expired

CSRF = {"X-Requested-With": "housemuch"}
BODY = {
    "situation": {
        "home": "no_home",
        "household_head": True,
        "first_home": True,
        "newlywed": True,
        "children": 1,
    },
    "sensitive": {"disabled": True, "multicultural": False},
    "amounts": {"savings": 150_000_000, "annual_income": 70_000_000},
}


@pytest.fixture
async def ctx(session: AsyncSession) -> AsyncIterator[tuple[AsyncClient, AsyncSession, int]]:
    user = await auth_repo.find_or_create_user(session, "google", "cp", "설문테스터")
    user_id = user.id
    await auth_svc.give_consent(session, user)
    token = new_session_token()
    await auth_repo.create_session(
        session, token_hash(token), user_id, datetime.now(UTC) + timedelta(days=1)
    )
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        c.cookies.set("hm_session", token)
        yield c, session, user_id


async def _row(session: AsyncSession, user_id: int) -> ConsultProfile | None:
    session.expire_all()
    return await session.scalar(select(ConsultProfile).where(ConsultProfile.user_id == user_id))


async def test_requires_login_and_csrf(ctx: tuple[AsyncClient, AsyncSession, int]) -> None:
    client, _, _ = ctx
    assert (await client.put("/me/consult-profile", json=BODY)).status_code == 403
    client.cookies.clear()
    assert (await client.get("/me/consult-profile")).status_code == 401


async def test_nothing_is_stored_without_consent(
    ctx: tuple[AsyncClient, AsyncSession, int],
) -> None:
    client, session, user_id = ctx
    r = await client.put(
        "/me/consult-profile",
        json={**BODY, "save_situation": False, "save_amounts": True},
        headers=CSRF,
    )
    assert r.status_code == 200 and r.json()["saved"] is False
    assert await _row(session, user_id) is None


async def test_situation_only_and_sensitive_needs_its_own_consent(
    ctx: tuple[AsyncClient, AsyncSession, int], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, session, user_id = ctx
    out = (
        await client.put("/me/consult-profile", json={**BODY, "save_situation": True}, headers=CSRF)
    ).json()
    assert out["saved"] and out["situation"]["newlywed"] is True
    assert out["sensitive"] is None and out["amounts"] is None  # 동의하지 않은 항목은 저장 안 함
    row = await _row(session, user_id)
    assert row is not None and row.sensitive_enc is None and row.amounts_enc is None
    # 민감정보도 암호화: 키가 없으면 저장을 거절한다(평문으로 남기지 않음)
    monkeypatch.setattr(svc, "_key", lambda: None)
    no_key = await client.put(
        "/me/consult-profile",
        json={**BODY, "save_situation": True, "save_sensitive": True},
        headers=CSRF,
    )
    assert no_key.status_code == 409
    key = new_key()
    monkeypatch.setattr(svc, "_key", lambda: key)
    out2 = (
        await client.put(
            "/me/consult-profile",
            json={**BODY, "save_situation": True, "save_sensitive": True},
            headers=CSRF,
        )
    ).json()
    assert out2["sensitive"] == {"disabled": True, "multicultural": False}
    row = await _row(session, user_id)
    assert row is not None and row.sensitive_enc and "disabled" not in row.sensitive_enc  # 암호문만


async def test_amounts_are_encrypted_and_need_a_key(
    ctx: tuple[AsyncClient, AsyncSession, int], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, session, user_id = ctx
    body = {**BODY, "save_situation": True, "save_amounts": True}
    monkeypatch.setattr(svc, "_key", lambda: None)
    r = await client.put("/me/consult-profile", json=body, headers=CSRF)
    assert r.status_code == 409  # 키가 없으면 금액 저장만 거절
    key = new_key()
    monkeypatch.setattr(svc, "_key", lambda: key)
    out = (await client.put("/me/consult-profile", json=body, headers=CSRF)).json()
    assert out["amounts"]["savings"] == 150_000_000 and out["amounts_saving_available"]
    row = await _row(session, user_id)
    assert (
        row is not None and row.amounts_enc and "150000000" not in row.amounts_enc
    )  # DB에는 암호문만
    # 저장 동의를 끄면 모두 지운다
    await client.put("/me/consult-profile", json={**BODY, "save_situation": False}, headers=CSRF)
    assert await _row(session, user_id) is None


async def test_recheck_after_90_days_and_delete_after_30_days_away(
    ctx: tuple[AsyncClient, AsyncSession, int],
) -> None:
    client, session, user_id = ctx
    await client.put("/me/consult-profile", json={**BODY, "save_situation": True}, headers=CSRF)
    assert (await client.get("/me/consult-profile")).json()["needs_recheck"] is False
    long_ago = datetime.now(UTC) - timedelta(days=91)
    await session.execute(
        update(ConsultProfile).values(confirmed_at=long_ago, last_seen_at=long_ago)
    )
    assert (await client.get("/me/consult-profile")).json()["needs_recheck"] is True
    # 접속(로그인 확인)하면 마지막 접속이 새로워져 지워지지 않는다
    await session.execute(
        update(ConsultProfile).values(last_seen_at=datetime.now(UTC) - timedelta(days=31))
    )
    assert (await client.get("/auth/me")).json()["logged_in"] is True
    assert (await purge_expired(session, datetime.now(UTC)))["consult_profiles"] == 0
    # 30일 넘게 접속하지 않으면 지운다
    await session.execute(
        update(ConsultProfile).values(last_seen_at=datetime.now(UTC) - timedelta(days=31))
    )
    assert (await purge_expired(session, datetime.now(UTC)))["consult_profiles"] == 1
    assert await _row(session, user_id) is None


async def test_delete_and_account_deletion(ctx: tuple[AsyncClient, AsyncSession, int]) -> None:
    client, session, user_id = ctx
    await client.put("/me/consult-profile", json={**BODY, "save_situation": True}, headers=CSRF)
    assert (await client.delete("/me/consult-profile", headers=CSRF)).status_code == 204
    assert await _row(session, user_id) is None
    await client.put("/me/consult-profile", json={**BODY, "save_situation": True}, headers=CSRF)
    assert (await client.delete("/auth/account", headers=CSRF)).status_code == 204
    assert await _row(session, user_id) is None


async def test_browser_preflight_allows_put(ctx: tuple[AsyncClient, AsyncSession, int]) -> None:
    # 프론트엔드(다른 출처)에서 설문을 PUT으로 저장하려면 사전 요청이 통과해야 한다(빠져 있어 저장이 막혔던 문제)
    client, _, _ = ctx
    r = await client.options(
        "/me/consult-profile",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "content-type,x-requested-with",
        },
    )
    assert r.status_code == 200
    assert "PUT" in r.headers["access-control-allow-methods"]
