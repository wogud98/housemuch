# 하우스머치 backend 이미지. api와 worker가 같은 이미지를 쓰고, 실행 명령만 다르다.
FROM python:3.13-slim

# uv 실행 파일만 공식 이미지에서 복사해 온다(버전 고정).
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /usr/local/bin/uv

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

# 의존성 먼저 설치: 코드만 바뀌었을 때 이 단계를 캐시로 건너뛰어 빌드가 빠르다.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY app ./app

# root가 아닌 사용자로 실행한다(컨테이너가 뚫려도 피해를 줄인다).
RUN useradd --create-home --uid 1000 appuser
USER appuser

ENV PATH="/app/.venv/bin:$PATH"
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
