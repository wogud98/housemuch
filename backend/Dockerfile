# 하우스머치 backend 이미지. api와 worker가 같은 이미지를 쓰고, 실행 명령만 다르다.
# 빌드 기준 폴더는 저장소 최상위(knowledge/를 함께 넣기 위해). 넣을 파일은 Dockerfile.dockerignore가 정한다.
FROM python:3.15-slim

# uv 실행 파일만 공식 이미지에서 복사해 온다(버전 고정).
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /usr/local/bin/uv

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

# 의존성 먼저 설치: 코드만 바뀌었을 때 이 단계를 캐시로 건너뛰어 빌드가 빠르다.
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY backend/app ./app
# 운영 서버에서 배포할 때 DB 마이그레이션을 적용한다(alembic upgrade head)
COPY backend/alembic.ini ./alembic.ini
COPY backend/migrations ./migrations
# 대출 규정 등 지식 번들(규칙 파일은 코드와 함께 배포한다, ADR-0004)
COPY knowledge ./knowledge

# root가 아닌 사용자로 실행한다(컨테이너가 뚫려도 피해를 줄인다).
RUN useradd --create-home --uid 1000 appuser
USER appuser

ENV PATH="/app/.venv/bin:$PATH"
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
