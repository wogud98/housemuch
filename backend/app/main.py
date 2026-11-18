"""FastAPI 앱의 시작점.

실행: `uv run uvicorn app.main:app --reload`
"""

from fastapi import FastAPI

from app.api.v1 import router as v1_router
from app.core.config import Environment, Settings, get_settings
from app.core.logging import configure_logging
from app.core.observability import init_sentry


def create_app(settings: Settings | None = None) -> FastAPI:
    """앱을 만드는 함수(팩토리).

    테스트에서 원하는 설정을 넣어 앱을 만들 수 있도록 전역 변수 대신 함수로 만든다.
    설정이 잘못됐으면(예: 운영 환경 + 무료 LLM) Settings를 만드는 순간 오류가 나서
    서버가 뜨지 않는다.
    """
    settings = settings or get_settings()
    configure_logging()
    init_sentry(settings)

    app = FastAPI(
        title="하우스머치 API",
        version="0.1.0",
        # 운영에서는 API 문서 페이지(/docs)를 숨겨 공격 표면을 줄인다.
        docs_url=None if settings.env is Environment.PRODUCTION else "/docs",
        redoc_url=None,
    )
    app.include_router(v1_router)
    return app


app = create_app()
