"""작은 개인 데이터 암호화(상담 설문의 자산·소득, specs/003 6-1). 키는 운영 비밀값 PROFILE_ENC_KEY(Fernet).

Fernet = AES-128-CBC + HMAC-SHA256(인증된 암호화). 키가 없거나 맞지 않으면 CryptoUnavailable / 복호화 실패를 낸다.
"""

import json
from typing import Any

from cryptography.fernet import Fernet, InvalidToken


class CryptoUnavailable(RuntimeError):
    """암호화 키가 설정되지 않음."""


def _fernet(key: str | None) -> Fernet:
    if not key:
        raise CryptoUnavailable("PROFILE_ENC_KEY가 없습니다")
    return Fernet(key.encode())


def encrypt_json(data: dict[str, Any], key: str | None) -> str:
    return _fernet(key).encrypt(json.dumps(data, separators=(",", ":")).encode()).decode()


def decrypt_json(token: str, key: str | None) -> dict[str, Any] | None:
    """복호화. 키가 바뀌어 풀 수 없으면 None(저장된 금액은 버리고 다시 입력받는다)."""
    try:
        value: dict[str, Any] = json.loads(_fernet(key).decrypt(token.encode()))
    except InvalidToken:
        return None
    return value


def new_key() -> str:
    """운영 키 만들기용(scripts에서 한 번)."""
    return Fernet.generate_key().decode()
