"""로그인 흐름(ADR-0006): 시작 → 콜백 → 쿠키 → 동의 → 로그아웃·탈퇴. 제공자 호출과 Redis는 가짜."""

from collections.abc import AsyncIterator
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.oauth import Profile, ProviderConfig
from app.core.config import Settings, get_settings
from app.db.redis import redis_dep
from app.db.session import get_session
from app.main import create_app
from app.models import AuthIdentity, Session, User
from app.services import auth as auth_svc

CSRF = {"X-Requested-With": "housemuch"}
SEEN: dict[str, str] = {}


class FakeKV:
    def __init__(self) -> None:
        self.data: dict[str, Any] = {}

    async def get(self, key: str) -> Any:
        return self.data.get(key)

    async def set(self, key: str, value: str, ex: int | None = None) -> None:
        self.data[key] = value

    async def delete(self, key: str) -> None:
        self.data.pop(key, None)

    async def getdel(self, key: str) -> Any:
        return self.data.pop(key, None)

    async def incr(self, key: str) -> int:
        self.data[key] = int(self.data.get(key, 0)) + 1
        return int(self.data[key])

    async def expire(self, key: str, seconds: int) -> None:
        return None

    async def decr(self, key: str) -> int:
        self.data[key] = int(self.data.get(key, 0)) - 1
        return int(self.data[key])


@pytest.fixture
async def client(
    session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[AsyncClient]:
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_ID", "test-client")
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_SECRET", "test-secret")
    monkeypatch.setenv("KAKAO_REST_API_KEY", "")  # .env의 실제 키와 무관하게 "카카오 미설정" 상태로
    get_settings.cache_clear()

    async def exchange(http: httpx.AsyncClient, cfg: ProviderConfig, **kw: str) -> str:
        SEEN.update(kw)
        return "provider-access-token"

    async def profile(http: httpx.AsyncClient, cfg: ProviderConfig, token: str) -> Profile:
        return Profile("google-sub-123", "재형")

    monkeypatch.setattr(auth_svc, "exchange_code", exchange)
    monkeypatch.setattr(auth_svc, "fetch_profile", profile)
    kv = FakeKV()
    app = create_app(Settings())

    async def s_override() -> AsyncIterator[AsyncSession]:
        yield session

    async def kv_override() -> FakeKV:
        return kv

    app.dependency_overrides[get_session] = s_override
    app.dependency_overrides[redis_dep] = kv_override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://localhost:8000") as c:
        yield c


async def _login(client: AsyncClient) -> tuple[str, str]:
    start = await client.get("/auth/google/login")
    assert start.status_code == 302
    loc = urlparse(start.headers["location"])
    q = parse_qs(loc.query)
    assert (
        loc.netloc == "accounts.google.com"
        and q["code_challenge_method"] == ["S256"]
        and q["scope"] == ["openid profile"]
    )
    state = q["state"][0]
    cb = await client.get("/auth/google/callback", params={"code": "auth-code", "state": state})
    assert cb.status_code == 302
    return state, cb.headers["location"]


async def test_login_consent_logout_and_delete(client: AsyncClient, session: AsyncSession) -> None:
    state, front = await _login(client)
    assert front.endswith(
        "/auth/done?login=consent"
    )  # 완료 페이지로(팝업이면 원래 창에 알림). 첫 로그인은 동의 필요
    assert client.cookies.get("hm_session")
    assert len(SEEN["verifier"]) >= 43  # PKCE verifier가 토큰 교환에 함께 간다

    me = (await client.get("/auth/me")).json()
    assert (
        me["logged_in"]
        and me["nickname"] == "재형"
        and me["provider"] == "google"
        and me["needs_consent"]
    )

    assert (
        await client.post("/auth/consent", json={"age14": True, "agree_policy": True})
    ).status_code == 403  # CSRF 헤더 없음
    assert (
        await client.post("/auth/consent", json={"age14": True, "agree_policy": True}, headers=CSRF)
    ).status_code == 204
    assert not (await client.get("/auth/me")).json()["needs_consent"]

    # 같은 state를 다시 쓰면 실패(한 번만)
    replay = await client.get("/auth/google/callback", params={"code": "auth-code", "state": state})
    assert replay.headers["location"].endswith("?login=failed")

    assert (await client.post("/auth/logout", headers=CSRF)).status_code == 204
    client.cookies.clear()
    assert not (await client.get("/auth/me")).json()["logged_in"]

    # 다시 로그인하면 같은 계정(중복 생성 없음), 이미 동의했으니 바로 ok
    _, front2 = await _login(client)
    assert front2.endswith("?login=ok")
    assert await session.scalar(select(func.count()).select_from(User)) == 1

    assert (await client.delete("/auth/account", headers=CSRF)).status_code == 204
    for model in (User, AuthIdentity, Session):
        assert (
            await session.scalar(select(func.count()).select_from(model)) == 0
        )  # 탈퇴하면 모두 지움


async def test_bad_state_and_unconfigured_provider(client: AsyncClient) -> None:
    r = await client.get("/auth/google/callback", params={"code": "x", "state": "never-issued"})
    assert r.headers["location"].endswith("?login=failed")
    unavailable = await client.get("/auth/kakao/login")  # 카카오 키 없음 → 지도 화면에서 안내
    assert unavailable.status_code == 302 and unavailable.headers["location"].endswith(
        "?login=unavailable"
    )
    assert (await client.get("/auth/naver/login")).status_code == 422


async def test_popup_flag_round_trips_to_done_page(client: AsyncClient) -> None:
    """팝업으로 시작한 로그인은 완료 페이지 주소에 popup=1이 붙는다(원래 창에 알리고 닫히게). 취소해도 마찬가지."""
    start = await client.get("/auth/google/login", params={"popup": "true"})
    state = parse_qs(urlparse(start.headers["location"]).query)["state"][0]
    cb = await client.get("/auth/google/callback", params={"code": "c", "state": state})
    assert cb.headers["location"].endswith("/auth/done?login=consent&popup=1")

    start2 = await client.get("/auth/google/login", params={"popup": "true"})
    state2 = parse_qs(urlparse(start2.headers["location"]).query)["state"][0]
    cancel = await client.get(
        "/auth/google/callback", params={"error": "access_denied", "state": state2}
    )
    assert cancel.headers["location"].endswith("/auth/done?login=cancelled&popup=1")
    # 취소한 state는 지워져 다시 쓸 수 없다
    replay = await client.get("/auth/google/callback", params={"code": "c", "state": state2})
    assert replay.headers["location"].endswith("/auth/done?login=failed")


async def test_callback_needs_the_browser_that_started_login(client: AsyncClient) -> None:
    """로그인 CSRF: 남이 시작한 로그인의 완료 링크(브라우저 쿠키 없음)는 거절, 팝업이면 실패도 popup=1로."""
    start = await client.get("/auth/google/login", params={"popup": "true"})
    assert start.cookies.get("hm_login")
    state = parse_qs(urlparse(start.headers["location"]).query)["state"][0]
    client.cookies.clear()  # 다른 브라우저(피해자)
    cb = await client.get("/auth/google/callback", params={"code": "c", "state": state})
    assert cb.headers["location"].endswith("/auth/done?login=failed&popup=1")
    assert "hm_session" not in cb.cookies
