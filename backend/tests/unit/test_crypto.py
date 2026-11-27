import pytest

from app.core.crypto import CryptoUnavailable, decrypt_json, encrypt_json, new_key


def test_round_trip_and_ciphertext_hides_values() -> None:
    key = new_key()
    token = encrypt_json({"savings": 150_000_000}, key)
    assert "150000000" not in token
    assert decrypt_json(token, key) == {"savings": 150_000_000}


def test_wrong_key_gives_none_and_missing_key_raises() -> None:
    token = encrypt_json({"a": 1}, new_key())
    assert decrypt_json(token, new_key()) is None  # 키가 바뀌면 버리고 다시 입력받는다
    with pytest.raises(CryptoUnavailable):
        encrypt_json({"a": 1}, None)
