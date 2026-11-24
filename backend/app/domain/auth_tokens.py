"""로그인에 쓰는 무작위 값·해시(ADR-0006). 순수 로직.

- PKCE(RFC 7636): code_verifier(43~128자) → code_challenge = BASE64URL(SHA-256(verifier)), 방식 S256.
- state: 로그인 시작과 콜백을 잇는 일회용 값(CSRF 방지). 세션 토큰: 쿠키에 넣는 무작위 값, DB에는 SHA-256만.
"""

import base64
import hashlib
import secrets


def new_verifier() -> str:
    return secrets.token_urlsafe(64)[:96]


def challenge_s256(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def new_state() -> str:
    return secrets.token_urlsafe(32)


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
