"""arq worker 설정.

실행: `uv run arq app.workers.main.WorkerSettings`

arq는 Redis를 큐로 쓰는 async 작업 실행기다. (ADR-0007)
- functions: API가 큐에 넣은 작업을 처리할 함수 목록 (2차 기능의 AI 리포트 등)
- cron_jobs: 정해진 시각에 자동으로 실행할 작업
"""

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, ClassVar

import httpx
from arq import cron
from arq.connections import RedisSettings

from app.clients.datago import DatagoClient
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import get_engine, make_sessionmaker
from app.services import chat as chat_svc
from app.services import feedback as feedback_svc
from app.services.price_stats import recompute_price_stats
from app.services.refresh import refresh_recent

logger = logging.getLogger(__name__)

# 한국 표준시(UTC+9). 한국은 서머타임이 없어 고정 시차로 충분하다.
KST = timezone(timedelta(hours=9), name="KST")


async def heartbeat(ctx: dict[str, Any]) -> None:
    """worker가 살아서 정기 작업을 돌리고 있는지 로그로 확인하기 위한 작업.

    ctx는 arq가 넘겨주는 실행 정보(Redis 연결, 작업 ID 등)다.
    """
    logger.info("worker heartbeat")


async def recompute_stats(ctx: dict[str, Any], base_ym: str) -> int:
    """기준 월(YYYYMM)의 시세를 다시 계산한다."""
    async with make_sessionmaker(get_engine())() as session:
        return await recompute_price_stats(session, base_ym)


async def daily_refresh(ctx: dict[str, Any]) -> dict[str, Any]:
    """매일 새벽: 최근 3개월 실거래를 다시 받고 시세를 다시 계산한다(app/services/refresh.py)."""
    key = get_settings().data_go_kr_service_key
    if key is None or not key.get_secret_value().strip():
        logger.error("DATA_GO_KR_SERVICE_KEY가 없어 매일 재수집을 건너뜀")
        return {"skipped": "no key"}
    async with httpx.AsyncClient() as http, make_sessionmaker(get_engine())() as session:
        client = DatagoClient(key.get_secret_value(), http)
        r = await refresh_recent(session, client, today=datetime.now(KST).date())
    # 결과는 arq가 Redis에 잠시 보관한다(작업 기록 확인용). 비밀값은 넣지 않는다.
    return {
        "months": r.months,
        "done": r.ingest.done,
        "failed": len(r.ingest.failed),
        "stopped_by_quota": r.ingest.stopped_by_quota,
        "stats_rows": r.stats_rows,
    }


async def purge_old_records(ctx: dict[str, Any]) -> dict[str, int]:
    """매일: 처리방침의 보관 기간이 지난 기록 지우기 — 의견 1년(services/feedback), 👍/👎·상담 이용 기록 180일(services/chat)."""
    now = datetime.now(KST)
    async with make_sessionmaker(get_engine())() as session:
        feedback = await feedback_svc.purge_old(session, now)
        ratings, events = await chat_svc.purge_old(session, now)
    return {"feedback": feedback, "chat_ratings": ratings, "chat_events": events}


async def feedback_digest(ctx: dict[str, Any]) -> int:
    """매일 아침 7시: 어제부터 쌓인 의견을 정리 메일 한 통으로(사용자 결정 2026-11-26). 메일 설정이 없으면 건너뜀."""
    mailer = feedback_svc.mailer_from_settings()
    if mailer is None:
        logger.info("의견 메일 설정이 없어 정리 메일을 건너뜀(의견은 DB에 쌓임)")
        return 0
    async with make_sessionmaker(get_engine())() as session:
        return await feedback_svc.send_digest(session, mailer, datetime.now(KST))


async def startup(ctx: dict[str, Any]) -> None:
    configure_logging()
    logger.info("worker started")


class WorkerSettings:
    """arq가 이 클래스의 속성을 읽어 worker를 설정한다."""

    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    on_startup = startup
    # cron 시각을 한국 시간으로 해석한다(컨테이너는 UTC로 돈다).
    timezone = KST
    functions: ClassVar[list[Any]] = [
        heartbeat,
        recompute_stats,
        daily_refresh,
        purge_old_records,
        feedback_digest,
    ]
    cron_jobs: ClassVar[list[Any]] = [
        cron(heartbeat, minute=0),  # 매시 정각
        # 매일 새벽 4시(KST). 약 3,100회 호출이라 기본 제한 시간(5분)으로는 부족해 1시간을 준다.
        # unique=True: 이전 실행이 아직 돌고 있으면 겹쳐서 시작하지 않는다.
        cron(daily_refresh, hour=4, minute=0, timeout=3600, unique=True, max_tries=1),
        # 매일 새벽 3시 반: 보관 기간이 지난 기록 지우기(의견 1년, 👍/👎·이용 기록 180일)
        cron(purge_old_records, hour=3, minute=30, unique=True, max_tries=1),
        # 매일 아침 7시: 쌓인 의견을 원문 그대로 메일 한 통으로(사용자 결정 2026-11-26)
        cron(feedback_digest, hour=7, minute=0, unique=True, max_tries=1),
    ]
