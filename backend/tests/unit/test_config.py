"""설정 안전장치 테스트 (ADR-0005: 운영 환경에서는 유료 LLM 등급만 허용)."""

import pytest
from pydantic import ValidationError

from app.core.config import Environment, LlmTier, Settings


def test_production_with_free_llm_tier_is_rejected() -> None:
    with pytest.raises(ValidationError, match="LLM_TIER=paid"):
        Settings(env=Environment.PRODUCTION, llm_tier=LlmTier.FREE)


# 운영에서 함께 꼭 있어야 하는 값(진짜 접속 IP 계산·IP 해시 비밀값)
PROD_REQUIRED = {"forwarded_client_hops": 2, "quota_hash_secret": "test-secret"}


def test_production_with_paid_llm_tier_is_allowed() -> None:
    settings = Settings.model_validate({"env": "production", "llm_tier": "paid", **PROD_REQUIRED})
    assert settings.llm_tier is LlmTier.PAID


@pytest.mark.parametrize(
    ("override", "message"),
    [
        ({"forwarded_client_hops": 0}, "FORWARDED_CLIENT_HOPS"),
        ({"quota_hash_secret": None}, "QUOTA_HASH_SECRET"),
    ],
)
def test_production_requires_client_ip_settings(override: dict[str, object], message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        Settings.model_validate(
            {"env": "production", "llm_tier": "paid", **PROD_REQUIRED, **override}
        )


def test_development_with_free_llm_tier_is_allowed() -> None:
    settings = Settings(env=Environment.DEVELOPMENT, llm_tier=LlmTier.FREE)
    assert settings.llm_tier is LlmTier.FREE


def test_env_variables_are_read(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("LLM_TIER", "free")
    with pytest.raises(ValidationError):
        Settings()


def test_secret_values_are_masked_in_repr() -> None:
    settings = Settings(
        gemini_api_key="real-key-value",
        childcare_api_key="cc-key",
        kindergarten_api_key="kg-key",  # gitleaks:allow — 테스트용 가짜 값
    )
    text = repr(settings)
    assert "real-key-value" not in text and "cc-key" not in text and "kg-key" not in text


def test_quota_window_must_divide_a_day() -> None:
    """질문 수 구간은 자정에 맞도록 24의 약수만(0·5 같은 값은 거절)."""
    import pytest
    from pydantic import ValidationError

    for bad in (0, 5, 25):
        with pytest.raises(ValidationError):
            Settings(chat_quota_window_hours=bad)
    assert Settings(chat_quota_window_hours=6).chat_quota_window_hours == 6
