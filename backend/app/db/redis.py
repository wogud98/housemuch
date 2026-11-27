"""Redis 연결(ADR-0007): 챗봇 질문 수 제한 카운터, 대화 상태(1시간). 앱 전체에서 하나만 만든다."""

from functools import lru_cache
from typing import Any, Protocol

from redis.asyncio import Redis

from app.core.config import get_settings


@lru_cache
def get_redis() -> "Redis":
    client: Redis = Redis.from_url(get_settings().redis_url, decode_responses=True)
    return client


async def redis_dep() -> "Redis":
    """FastAPI 의존성(테스트는 가짜로 바꿔 끼운다)."""
    return get_redis()


class CacheKV(Protocol):
    """Redis 중 읽기·쓰기만(캐시용). 테스트는 이 모양의 가짜를 넣는다."""

    async def get(self, key: str) -> Any: ...
    async def set(self, key: str, value: str, ex: int | None = None) -> Any: ...


class KV(CacheKV, Protocol):
    """앱이 쓰는 Redis 기능(카운터·대화 상태). 정의는 이 한 곳(2026-11-27 정리: 상담 서비스 안에 있어 다른 서비스가 가져다 썼다)."""

    async def incr(self, key: str) -> int: ...
    async def expire(self, key: str, seconds: int) -> Any: ...
    async def decr(self, key: str) -> int: ...
    async def delete(self, key: str) -> Any: ...
    async def getdel(self, key: str) -> Any: ...


# 날짜·구간 이름이 붙은 카운터는 구간이 지나면 새 키를 쓰므로 넉넉히 두고 지운다
COUNTER_TTL_S = 2 * 24 * 3600


async def incr_with_ttl(kv: KV, key: str, ttl_s: int = COUNTER_TTL_S) -> int:
    """카운터를 1 올리고 새로 생긴 키면 만료를 건다 → 올린 뒤 값(요청 제한·질문 수·의견 횟수가 함께 씀)."""
    used = int(await kv.incr(key))
    if used == 1:
        await kv.expire(key, ttl_s)
    return used
