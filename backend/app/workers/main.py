"""arq worker 설정.

실행: `uv run arq app.workers.main.WorkerSettings`

arq는 Redis를 큐로 쓰는 async 작업 실행기다. (ADR-0007)
- functions: API가 큐에 넣은 작업을 처리할 함수 목록 (2차 기능의 AI 리포트 등)
- cron_jobs: 정해진 시각에 자동으로 실행할 작업 (매일 실거래 수집·집계·색인 → T-004부터 추가)
"""

import logging
from typing import Any, ClassVar

from arq import cron
from arq.connections import RedisSettings

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import get_engine, make_sessionmaker
from app.services.price_stats import recompute_price_stats

logger = logging.getLogger(__name__)


async def heartbeat(ctx: dict[str, Any]) -> None:
    """worker가 살아서 정기 작업을 돌리고 있는지 로그로 확인하기 위한 작업.

    ctx는 arq가 넘겨주는 실행 정보(Redis 연결, 작업 ID 등)다.
    """
    logger.info("worker heartbeat")


async def recompute_stats(ctx: dict[str, Any], base_ym: str) -> int:
    """기준 월(YYYYMM)의 시세를 다시 계산한다. 수집 작업이 끝난 뒤 실행한다(T-004에서 연결)."""
    async with make_sessionmaker(get_engine())() as session:
        return await recompute_price_stats(session, base_ym)


async def startup(ctx: dict[str, Any]) -> None:
    configure_logging()
    logger.info("worker started")


class WorkerSettings:
    """arq가 이 클래스의 속성을 읽어 worker를 설정한다."""

    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    on_startup = startup
    functions: ClassVar[list[Any]] = [heartbeat, recompute_stats]
    # 매시 정각에 heartbeat 실행. 실제 수집 작업도 이런 식으로 등록한다.
    cron_jobs: ClassVar[list[Any]] = [cron(heartbeat, minute=0)]
