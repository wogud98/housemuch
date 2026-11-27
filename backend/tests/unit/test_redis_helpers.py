"""카운터 도우미(app/db/redis.incr_with_ttl): 새 키에만 만료를 건다."""

from typing import Any, cast

from app.db.redis import COUNTER_TTL_S, KV, incr_with_ttl


class Mem:
    def __init__(self) -> None:
        self.n: dict[str, int] = {}
        self.ttl: dict[str, int] = {}

    async def incr(self, key: str) -> int:
        self.n[key] = self.n.get(key, 0) + 1
        return self.n[key]

    async def expire(self, key: str, seconds: int) -> Any:
        self.ttl[key] = seconds


async def test_expire_only_on_first_increment() -> None:
    mem = Mem()
    kv = cast(KV, mem)  # 쓰는 두 기능(incr·expire)만 있는 가짜
    assert await incr_with_ttl(kv, "a") == 1
    assert mem.ttl == {"a": COUNTER_TTL_S}
    mem.ttl.clear()
    assert await incr_with_ttl(kv, "a", 60) == 2
    assert mem.ttl == {}  # 이미 있는 키는 만료를 다시 걸지 않는다
