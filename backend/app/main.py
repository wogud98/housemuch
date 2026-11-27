"""FastAPI 앱의 시작점.

실행: `uv run uvicorn app.main:app --reload`
"""

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.rate_limit import RateLimitMiddleware
from app.api.v1 import router as v1_router
from app.core.config import Environment, Settings, get_settings
from app.core.errors import AppError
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
        # API 명세(JSON)도 운영에서는 숨긴다(문서 페이지만 숨기면 명세는 그대로 공개됨, 2026-11-25 점검)
        openapi_url=None if settings.env is Environment.PRODUCTION else "/openapi.json",
    )
    # IP별 분당 요청 제한. 먼저 추가해 안쪽에 둔다(나중에 추가한 CORS가 바깥: 429 응답에도 CORS 헤더가 붙음)
    app.add_middleware(
        RateLimitMiddleware,
        enabled=settings.rate_limit_on,
        hops=settings.forwarded_client_hops,
    )
    # CORS: 프론트엔드(다른 주소)의 브라우저 코드가 이 API를 부를 수 있게 허용한다.
    # 허용 주소를 설정으로만 받는다. "*"(모든 사이트)는 쓰지 않는다.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=[
            "GET",
            "POST",
            "PUT",
            "DELETE",
        ],  # POST: 대출 계산·상담·로그인 동의/로그아웃, PUT: 상담 전 설문 저장, DELETE: 탈퇴
        # X-Requested-With: 상태를 바꾸는 로그인 요청의 CSRF 확인 헤더(다른 사이트의 폼 전송으로는 붙일 수 없다)
        allow_headers=["Content-Type", "X-Requested-With"],
        allow_credentials=True,  # 세션 쿠키(ADR-0006). 허용 출처는 cors_origins 목록만
    )
    app.include_router(v1_router)

    # 서비스·도메인 오류(AppError) → {"detail": 안내 문구}와 그 오류의 상태 코드(라우트마다 바꾸지 않는다, 2026-11-27)
    async def app_error(_: Request, exc: Exception) -> JSONResponse:
        if not isinstance(exc, AppError):  # 등록한 종류만 오므로 실제로는 없음(타입 좁히기)
            raise exc
        return JSONResponse({"detail": exc.detail}, status_code=exc.status)

    app.add_exception_handler(AppError, app_error)
    return app


app = create_app()
