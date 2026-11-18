"""설정 안전장치 테스트 (ADR-0005: 운영 환경에서는 유료 LLM 등급만 허용)."""

import pytest
from pydantic import ValidationError

from app.core.config import Environment, LlmTier, Settings


def test_production_with_free_llm_tier_is_rejected() -> None:
    with pytest.raises(ValidationError, match="LLM_TIER=paid"):
        Settings(env=Environment.PRODUCTION, llm_tier=LlmTier.FREE)


def test_production_with_paid_llm_tier_is_allowed() -> None:
    settings = Settings(env=Environment.PRODUCTION, llm_tier=LlmTier.PAID)
    assert settings.llm_tier is LlmTier.PAID


def test_development_with_free_llm_tier_is_allowed() -> None:
    settings = Settings(env=Environment.DEVELOPMENT, llm_tier=LlmTier.FREE)
    assert settings.llm_tier is LlmTier.FREE


def test_env_variables_are_read(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("LLM_TIER", "free")
    with pytest.raises(ValidationError):
        Settings()


def test_secret_values_are_masked_in_repr() -> None:
    settings = Settings(gemini_api_key="real-key-value")
    assert "real-key-value" not in repr(settings)
