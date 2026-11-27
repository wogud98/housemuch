"""로그인(ADR-0006): OAuth 인가 코드 + PKCE → 계정 → 서버 세션 쿠키.

- 로그인 시작: state·code_verifier를 만들어 Redis에 10분 두고 제공자 로그인 화면으로 보낸다.
  같은 state를 시작한 브라우저에도 짧은 쿠키(LOGIN_COOKIE)로 심는다.
- 콜백: state를 읽으며 바로 지우고(GETDEL, 동시에 두 번 와도 한 번만 통과), 브라우저 쿠키의 state와 같아야 한다
  (로그인 CSRF 방지: 남이 시작한 로그인의 완료 링크를 눌러도 그 사람 계정으로 로그인되지 않게). 그 뒤 코드를 토큰으로
  바꾸고, 프로필로 계정을 찾거나 만든다.
- 세션: 무작위 토큰을 HttpOnly 쿠키로, DB에는 SHA-256만. 30일 뒤 만료. 로그아웃·탈퇴는 즉시 지운다.
- 첫 로그인은 만 14세 이상 확인과 처리방침 동의를 받아야 상담 등 로그인 기능을 쓸 수 있다.
"""

import json
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.oauth import PROVIDERS, OAuthError, authorize_url, exchange_code, fetch_profile
from app.core.config import get_settings
from app.db.redis import KV
from app.domain.auth_tokens import (
    challenge_s256,
    new_session_token,
    new_state,
    new_verifier,
    token_hash,
)
from app.models.auth import User
from app.repositories import auth as repo

SESSION_COOKIE = "hm_session"
LOGIN_COOKIE = "hm_login"  # 로그인을 시작한 브라우저 표시(state 값, 10분)
SESSION_DAYS = 30
STATE_TTL_S = 10 * 60
# docs/privacy-policy.md 버전. 바꾸면 다음 로그인 때 다시 동의를 받는다
# (2026-11-28: 상담 전 설문·자산 암호화 저장·민감정보 별도 동의, 2026-11-28.2: 재리 꾸미기 아이템(옷장),
#  2026-11-28.3: 저장 동의를 "내 정보 저장" 하나로, 민감정보는 저장하지 않음)
POLICY_VERSION = "2026-11-28.3"


class AuthError(Exception):
    def __init__(self, message: str, *, popup: bool = False) -> None:
        super().__init__(message)
        self.popup = popup  # 실패해도 팝업 로그인이면 완료 페이지가 원래 창에 알리고 닫히게


class LoginProviderNotConfiguredError(AuthError):
    pass


@dataclass(frozen=True)
class LoginResult:
    token: str
    user: User
    needs_consent: bool
    popup: bool = False  # 팝업으로 시작한 로그인인가(완료 페이지가 원래 창에 알리고 닫힘)


def _creds(provider: str) -> tuple[str, str]:
    s = get_settings()
    if provider == "google":
        cid, sec = s.google_oauth_client_id, s.google_oauth_client_secret
    elif provider == "kakao":
        cid, sec = s.kakao_rest_api_key, s.kakao_client_secret
    else:
        raise AuthError("알 수 없는 로그인 방식")
    if not cid or sec is None or not sec.get_secret_value():
        raise LoginProviderNotConfiguredError(provider)
    return cid, sec.get_secret_value()


def redirect_uri(provider: str) -> str:
    return f"{get_settings().auth_public_base_url.rstrip('/')}/auth/{provider}/callback"


@dataclass(frozen=True)
class LoginStart:
    url: str  # 제공자 로그인 화면
    state: str  # 브라우저 쿠키(LOGIN_COOKIE)에도 심는다


async def start_login(kv: KV, provider: str, *, popup: bool = False) -> LoginStart:
    cid, _ = _creds(provider)
    state, verifier = new_state(), new_verifier()
    await kv.set(
        f"auth:state:{state}",
        json.dumps({"provider": provider, "verifier": verifier, "popup": popup}),
        ex=STATE_TTL_S,
    )
    url = authorize_url(
        PROVIDERS[provider], cid, redirect_uri(provider), state, challenge_s256(verifier)
    )
    return LoginStart(url, state)


def needs_consent(user: User) -> bool:
    return not (user.age14_confirmed and user.policy_version == POLICY_VERSION)


async def finish_login(
    session: AsyncSession,
    kv: KV,
    http: httpx.AsyncClient,
    provider: str,
    code: str,
    state: str,
    browser_state: str | None,
) -> LoginResult:
    raw = await kv.getdel(f"auth:state:{state}")  # 읽으며 지운다(한 번만)
    if not raw:
        raise AuthError("로그인 요청이 만료됐거나 올바르지 않습니다")
    saved = json.loads(raw)
    popup = bool(saved.get("popup"))
    if saved.get("provider") != provider:
        raise AuthError("로그인 요청이 올바르지 않습니다", popup=popup)
    if not browser_state or not secrets.compare_digest(browser_state, state):
        raise AuthError("로그인을 시작한 브라우저가 아닙니다", popup=popup)
    try:
        return await _complete(session, http, provider, code, saved)
    except AuthError as e:
        raise AuthError(str(e), popup=popup) from None


async def _complete(
    session: AsyncSession, http: httpx.AsyncClient, provider: str, code: str, saved: dict[str, Any]
) -> LoginResult:
    cid, secret = _creds(provider)
    cfg = PROVIDERS[provider]
    try:
        access = await exchange_code(
            http,
            cfg,
            client_id=cid,
            client_secret=secret,
            code=code,
            verifier=saved["verifier"],
            redirect_uri=redirect_uri(provider),
        )
        profile = await fetch_profile(http, cfg, access)
    except OAuthError as e:
        raise AuthError(str(e)) from None
    user = await repo.find_or_create_user(
        session, provider, profile.provider_user_id, profile.nickname
    )
    token = new_session_token()
    await repo.create_session(
        session, token_hash(token), user.id, datetime.now(UTC) + timedelta(days=SESSION_DAYS)
    )
    must_consent = needs_consent(user)  # 커밋 전에 읽는다(커밋 뒤에는 값이 만료돼 다시 조회해야 함)
    await session.commit()
    return LoginResult(token, user, must_consent, bool(saved.get("popup")))


async def abandon_login(kv: KV, state: str | None) -> bool:
    """사용자가 제공자 화면에서 취소한 경우: state를 지우고, 팝업으로 시작했는지 돌려준다."""
    if not state:
        return False
    raw = await kv.getdel(f"auth:state:{state}")
    try:
        return bool(raw and json.loads(raw).get("popup"))
    except ValueError:
        return False


async def current_user(session: AsyncSession, token: str | None) -> User | None:
    if not token:
        return None
    return await repo.user_by_session(session, token_hash(token), datetime.now(UTC))


async def give_consent(session: AsyncSession, user: User) -> None:
    user.age14_confirmed = True
    user.consented_at = datetime.now(UTC)
    user.policy_version = POLICY_VERSION
    await session.commit()


async def logout(session: AsyncSession, token: str) -> None:
    await repo.delete_session(session, token_hash(token))
    await session.commit()


async def delete_account(session: AsyncSession, user: User) -> None:
    await repo.delete_user(session, user.id)
    await session.commit()


async def provider_of(session: AsyncSession, user: User) -> str | None:
    return await repo.provider_of(session, user.id)
