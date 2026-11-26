"""LLM 제공자 연결(ADR-0005). langchain-google-genai는 이 파일에서만 import한다(제공자를 바꿀 때 여기만 고친다).

- 임베딩: gemini-embedding-001, 768차원(출력 차원 축소). 문서는 RETRIEVAL_DOCUMENT, 질문은 RETRIEVAL_QUERY.
- 키는 설정(GEMINI_API_KEY)에서만 읽고 로그·예외에 남기지 않는다.
"""

from typing import Any

from langchain_core.runnables import Runnable
from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
from pydantic import BaseModel

from app.core.config import get_settings
from app.models.knowledge import EMBEDDING_DIM

EMBEDDING_MODEL = "models/gemini-embedding-001"


class ProviderNotConfiguredError(RuntimeError):
    pass


def get_embeddings() -> GoogleGenerativeAIEmbeddings:
    key = get_settings().gemini_api_key
    if key is None or not key.get_secret_value():
        raise ProviderNotConfiguredError("GEMINI_API_KEY가 설정되지 않았습니다")
    return GoogleGenerativeAIEmbeddings(model=EMBEDDING_MODEL, google_api_key=key)


def embed_documents(texts: list[str]) -> list[list[float]]:
    emb = get_embeddings()
    return emb.embed_documents(
        texts, task_type="RETRIEVAL_DOCUMENT", output_dimensionality=EMBEDDING_DIM
    )


def embed_query(text: str) -> list[float]:
    emb = get_embeddings()
    return emb.embed_query(text, task_type="RETRIEVAL_QUERY", output_dimensionality=EMBEDDING_DIM)


class ProviderUnavailableError(RuntimeError):
    """모든 채팅 모델이 몰리거나 한도를 넘음(잠시 뒤 다시)."""


def _chat_models(
    temperature: float,
    names: list[str] | None = None,
    max_output_tokens: int | None = None,
    thinking_level: str | None = None,
) -> list[ChatGoogleGenerativeAI]:
    s = get_settings()
    if s.gemini_api_key is None or not s.gemini_api_key.get_secret_value():
        raise ProviderNotConfiguredError("GEMINI_API_KEY가 설정되지 않았습니다")
    return [
        ChatGoogleGenerativeAI(
            model=m,
            google_api_key=s.gemini_api_key,
            temperature=temperature,
            max_retries=1,
            timeout=60,
            # 생각 단계를 낮춘다(thinking_level은 lite 모델도 지원, thinking_budget=0은 lite가 거부 — 2026-11-25 실측)
            thinking_config={"thinking_level": thinking_level or s.gemini_thinking_level},
            max_output_tokens=max_output_tokens,
        )
        for m in (names or s.gemini_chat_models)
    ]


def chat_runnable(
    temperature: float = 0.2,
    schema: type[BaseModel] | None = None,
    *,
    models: list[str] | None = None,
    max_output_tokens: int | None = None,
    thinking_level: str | None = None,
) -> Runnable[Any, Any]:
    """채팅 모델(목록 순서대로 앞 모델이 실패하면 다음 모델). schema를 주면 그 형식(JSON 스키마)으로 받는다."""
    chats: list[Runnable[Any, Any]] = [
        m.with_structured_output(schema, method="json_schema") if schema else m
        for m in _chat_models(temperature, models, max_output_tokens, thinking_level)
    ]
    return chats[0].with_fallbacks(chats[1:]) if len(chats) > 1 else chats[0]
