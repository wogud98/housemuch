"""DB 연결(엔진)과 세션.

- 엔진: DB 연결 풀. 앱 전체에서 하나만 만든다.
- 세션: 작업 한 단위(요청 하나, 배치 하나)에서 쓰는 대화 창구. 쓰고 나면 닫는다.
"""

from collections.abc import AsyncIterator
from functools import lru_cache

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings


def make_engine(url: str, *, batch: bool = False) -> AsyncEngine:
    """pool_pre_ping: 오래 쉬던 연결이 끊겼는지 쓰기 전에 확인한다(서버 재시작 후 오류 방지).
    pool_size: 작은 서버(1GB)에 맞춰 연결 수를 적게 둔다.
    batch(worker·CLI 일괄 작업): 문장을 연결마다 준비해 두는 캐시(prepared statement, 연결당 100개)를 끈다.
    시세 저장처럼 수천 행짜리 다건 저장 문장은 길이마다 다른 문장이라, 한 연결로 여러 달을 계산하면 DB 쪽에
    준비된 문장이 쌓여 달마다 70~85MB씩 늘었다(운영 DB 컨테이너 450MB에서 메모리 부족으로 끊김, 2026-11-28).
    끄면 2MB대로 그대로였고 속도도 같았다. API는 짧은 같은 문장을 되풀이하므로 캐시를 둔다."""
    connect_args = {"prepared_statement_cache_size": 0} if batch else {}
    return create_async_engine(url, pool_pre_ping=True, pool_size=5, connect_args=connect_args)


@lru_cache
def get_engine(*, batch: bool = False) -> AsyncEngine:
    return make_engine(get_settings().database_url, batch=batch)


def make_sessionmaker(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    # expire_on_commit=False: 커밋한 뒤에도 객체 값을 다시 조회하지 않고 읽을 수 있게 한다.
    # async에서는 사실상 필수다(커밋 뒤 속성을 읽을 때 몰래 DB를 다시 부르는 일을 막는다).
    return async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    """FastAPI 의존성: 요청마다 세션을 하나 열고, 응답이 끝나면 닫는다."""
    async with make_sessionmaker(get_engine())() as session:
        yield session
