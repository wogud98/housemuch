"""Alembic 마이그레이션 실행 설정.

자주 쓰는 명령 (backend 폴더에서):
  uv run alembic revision --autogenerate -m "설명"   # 모델과 DB를 비교해 마이그레이션 파일 생성
  uv run alembic upgrade head                        # 최신 상태로 적용
  uv run alembic downgrade -1                        # 한 단계 되돌리기

자동 생성된 파일은 반드시 읽고 고친 뒤 커밋한다(자동 생성은 완벽하지 않다).
"""

import asyncio
from logging.config import fileConfig

from alembic import context
from geoalchemy2 import alembic_helpers
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

import app.models  # noqa: F401  모든 모델을 메타데이터에 등록한다
from app.core.config import get_settings
from app.db.base import Base

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _include_object(obj, name, type_, reflected, compare_to):  # type: ignore[no-untyped-def]
    # PostGIS가 스스로 만드는 테이블(spatial_ref_sys 등)은 우리 마이그레이션이 건드리지 않는다.
    if type_ == "table" and reflected and compare_to is None:
        return False
    # 이름이 _trgm으로 끝나는 검색용 trigram 인덱스는 식(expression)에 걸려 있어 모델로 표현하지 않는다.
    # 마이그레이션(search_trigram_indexes)에서 직접 만들고 지우므로 자동 비교에서 뺀다.
    if type_ == "index" and name and name.endswith("_trgm"):
        return False
    return alembic_helpers.include_object(obj, name, type_, reflected, compare_to)


def _configure(**kwargs: object) -> None:
    context.configure(
        target_metadata=target_metadata,
        include_object=_include_object,
        # GeoAlchemy2: 공간 컬럼·인덱스를 올바르게 만들고 지우도록 돕는다.
        process_revision_directives=alembic_helpers.writer,
        render_item=alembic_helpers.render_item,
        compare_type=True,
        **kwargs,  # type: ignore[arg-type]
    )


def run_migrations_offline() -> None:
    _configure(
        url=get_settings().database_url, literal_binds=True, dialect_opts={"paramstyle": "named"}
    )
    with context.begin_transaction():
        context.run_migrations()


def _run_sync(connection: Connection) -> None:
    _configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    engine = create_async_engine(get_settings().database_url, poolclass=pool.NullPool)
    async with engine.connect() as connection:
        await connection.run_sync(_run_sync)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
