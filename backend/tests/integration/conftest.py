"""DB 통합 테스트 준비.

- 개발 DB와 섞이지 않게 별도 DB(housemuch_test)를 쓴다.
- 테스트 실행을 시작할 때 한 번: DB가 없으면 만들고, 확장(PostGIS·pgvector)을 켜고, 마이그레이션을 최신으로 적용한다.
- 테스트마다: 트랜잭션 안에서 실행하고 끝나면 되돌린다(rollback). 그래서 테스트끼리 데이터가 섞이지 않는다.

DB가 필요하다: `docker compose -f infra/docker-compose.yml up -d db`
"""

import asyncio
import os
import subprocess
from collections.abc import AsyncIterator
from pathlib import Path

import asyncpg
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+asyncpg://housemuch:housemuch@localhost:5432/housemuch_test",
)
BACKEND_DIR = Path(__file__).resolve().parents[2]


async def _ensure_database(url: str) -> None:
    plain = url.replace("postgresql+asyncpg://", "postgresql://")
    base, _, db_name = plain.rpartition("/")
    try:
        admin = await asyncpg.connect(f"{base}/postgres", timeout=5)
    except (OSError, asyncpg.PostgresError) as e:
        raise pytest.UsageError(
            f"테스트 DB에 연결할 수 없습니다({e}). "
            "먼저 `docker compose -f infra/docker-compose.yml up -d db`를 실행하세요."
        ) from e
    try:
        exists = await admin.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", db_name)
        if not exists:
            await admin.execute(f'CREATE DATABASE "{db_name}"')
    finally:
        await admin.close()
    conn = await asyncpg.connect(plain)
    try:
        await conn.execute("CREATE EXTENSION IF NOT EXISTS postgis")
        await conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
    finally:
        await conn.close()


@pytest.fixture(scope="session")
def migrated_db_url() -> str:
    asyncio.run(_ensure_database(TEST_DATABASE_URL))
    # 마이그레이션은 별도 프로세스로 돌린다. 실제 배포와 같은 경로(alembic upgrade)를 검증하기 위해서다.
    subprocess.run(  # noqa: S603
        ["uv", "run", "alembic", "upgrade", "head"],  # noqa: S607
        cwd=BACKEND_DIR,
        env={**os.environ, "DATABASE_URL": TEST_DATABASE_URL},
        check=True,
        capture_output=True,
    )
    return TEST_DATABASE_URL


@pytest.fixture
async def session(migrated_db_url: str) -> AsyncIterator[AsyncSession]:
    engine = create_async_engine(migrated_db_url)
    async with engine.connect() as conn:
        outer = await conn.begin()
        # create_savepoint: 테스트 코드가 commit()을 불러도 바깥 트랜잭션은 남아 있어서 끝에 전부 되돌릴 수 있다.
        async with AsyncSession(bind=conn, join_transaction_mode="create_savepoint") as s:
            yield s
        await outer.rollback()
    await engine.dispose()
