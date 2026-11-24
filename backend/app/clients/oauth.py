"""Google·카카오 OAuth 2.0(인가 코드 + PKCE) 연결(ADR-0006).

- 제공자의 access token은 서버 안에서만 쓰고 브라우저로 보내지 않는다. 프로필(제공자 사용자 ID·닉네임)을 받은 뒤 버린다.
- 범위: Google openid·profile(이메일 안 받음), 카카오 profile_nickname.
- 보안: 클라이언트 시크릿·토큰은 예외 메시지·로그에 남기지 않는다.
"""

from dataclasses import dataclass
from urllib.parse import urlencode

import httpx


@dataclass(frozen=True)
class ProviderConfig:
    name: str
    authorize_url: str
    token_url: str
    profile_url: str
    scope: str


PROVIDERS: dict[str, ProviderConfig] = {
    "google": ProviderConfig(
        "google",
        "https://accounts.google.com/o/oauth2/v2/auth",
        "https://oauth2.googleapis.com/token",
        "https://openidconnect.googleapis.com/v1/userinfo",
        "openid profile",
    ),
    "kakao": ProviderConfig(
        "kakao",
        "https://kauth.kakao.com/oauth/authorize",
        "https://kauth.kakao.com/oauth/token",
        "https://kapi.kakao.com/v2/user/me",
        "profile_nickname",
    ),
}


class OAuthError(RuntimeError):
    pass


@dataclass(frozen=True)
class Profile:
    provider_user_id: str
    nickname: str


def authorize_url(
    cfg: ProviderConfig, client_id: str, redirect_uri: str, state: str, challenge: str
) -> str:
    params = {
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "scope": cfg.scope,
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    return f"{cfg.authorize_url}?{urlencode(params)}"


def _error_code(res: httpx.Response) -> str:
    """제공자 오류 응답에서 코드만 꺼낸다(예: invalid_grant, KOE320). 토큰·시크릿은 응답에 없다."""
    try:
        body = res.json()
    except ValueError:
        return ""
    if not isinstance(body, dict):
        return ""
    parts = [str(body.get(k)) for k in ("error", "error_code", "code") if body.get(k)]
    return " ".join(parts)[:80]


async def exchange_code(
    http: httpx.AsyncClient,
    cfg: ProviderConfig,
    *,
    client_id: str,
    client_secret: str,
    code: str,
    verifier: str,
    redirect_uri: str,
) -> str:
    data = {
        "grant_type": "authorization_code",
        "client_id": client_id,
        "client_secret": client_secret,
        "code": code,
        "code_verifier": verifier,
        "redirect_uri": redirect_uri,
    }
    try:
        res = await http.post(cfg.token_url, data=data, timeout=10)
    except httpx.HTTPError as e:
        raise OAuthError(f"{cfg.name}: 토큰 교환 연결 실패({type(e).__name__})") from None
    if res.is_error:  # 요청 본문(시크릿)은 남기지 않고, 제공자의 오류 코드만 남긴다
        raise OAuthError(f"{cfg.name}: 토큰 교환 실패 HTTP {res.status_code} {_error_code(res)}")
    try:
        token = res.json().get("access_token")
    except ValueError:
        raise OAuthError(f"{cfg.name}: 토큰 응답 형식 오류") from None
    if not token:
        raise OAuthError(f"{cfg.name}: 토큰 없음")
    return str(token)


async def fetch_profile(http: httpx.AsyncClient, cfg: ProviderConfig, access_token: str) -> Profile:
    try:
        res = await http.get(
            cfg.profile_url, headers={"Authorization": f"Bearer {access_token}"}, timeout=10
        )
    except httpx.HTTPError as e:
        raise OAuthError(f"{cfg.name}: 프로필 연결 실패({type(e).__name__})") from None
    if res.is_error:
        raise OAuthError(f"{cfg.name}: 프로필 조회 실패 HTTP {res.status_code} {_error_code(res)}")
    try:
        data = res.json()
    except ValueError:
        raise OAuthError(f"{cfg.name}: 프로필 응답 형식 오류") from None
    if cfg.name == "google":
        uid, nick = data.get("sub"), data.get("name") or data.get("given_name")
    else:
        account = data.get("kakao_account") or {}
        uid = data.get("id")
        nick = (account.get("profile") or {}).get("nickname") or (data.get("properties") or {}).get(
            "nickname"
        )
    if not uid:
        raise OAuthError(f"{cfg.name}: 사용자 ID 없음")
    return Profile(str(uid), str(nick or "사용자")[:50])
