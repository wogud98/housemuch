"""Redis 연결(ADR-0007): 챗봇 질문 수 제한 카운터, 대화 상태(1시간). 앱 전체에서 하나만 만든다."""

from functools import lru_cache

from redis.asyncio import Redis

from app.core.config import get_settings


@lru_cache
def get_redis() -> "Redis":
    client: Redis = Redis.from_url(get_settings().redis_url, decode_responses=True)
    return client


async def redis_dep() -> "Redis":
    """FastAPI 의존성(테스트는 가짜로 바꿔 끼운다)."""
    return get_redis()
