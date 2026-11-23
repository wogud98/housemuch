"""LLM 제공자 연결(ADR-0005). langchain-google-genai는 이 파일에서만 import한다(제공자를 바꿀 때 여기만 고친다).

- 임베딩: gemini-embedding-001, 768차원(출력 차원 축소). 문서는 RETRIEVAL_DOCUMENT, 질문은 RETRIEVAL_QUERY.
- 키는 설정(GEMINI_API_KEY)에서만 읽고 로그·예외에 남기지 않는다.
"""

from langchain_google_genai import GoogleGenerativeAIEmbeddings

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
