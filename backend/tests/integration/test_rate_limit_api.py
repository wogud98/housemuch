"""IP별 분당 요청 제한(api/rate_limit.py): 넘으면 429, 건강 확인은 제외, Redis 장애면 통과."""

from typing import Any

from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.db.redis import redis_dep
from app.domain import rate_limit
from app.main import create_app


class FakeKV:
    def __init__(self) -> None:
        self.data: dict[str, int] = {}

    async def incr(self, key: str) -> int:
        self.data[key] = self.data.get(key, 0) + 1
        return self.data[key]

    async def expire(self, key: str, seconds: int) -> None:
        return None


class BrokenKV:
    async def incr(self, key: str) -> Any:
        raise ConnectionError("redis down")


async def _client(kv: Any) -> AsyncClient:
    app = create_app(Settings(rate_limit_enabled=True))

    async def override() -> Any:
        return kv

    app.dependency_overrides[redis_dep] = override
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def test_over_limit_returns_429_and_health_is_exempt(monkeypatch: Any) -> None:
    monkeypatch.setattr(rate_limit, "DEFAULT", rate_limit.Bucket("api", 2))
    async with await _client(FakeKV()) as c:
        codes = [(await c.get("/stats", params={"level": "x"})).status_code for _ in range(3)]
        assert codes[:2] == [422, 422] and codes[2] == 429
        r = await c.get("/stats", params={"level": "x"})
        assert r.status_code == 429 and int(r.headers["retry-after"]) > 0
        for _ in range(5):
            assert (await c.get("/health")).status_code == 200


async def test_redis_failure_lets_requests_through() -> None:
    async with await _client(BrokenKV()) as c:
        assert (await c.get("/health")).status_code == 200
        assert (await c.get("/stats", params={"level": "x"})).status_code == 422  # 막히지 않음


async def test_off_by_default_outside_production() -> None:
    assert Settings().rate_limit_on is False
    prod = {
        "env": "production",
        "llm_tier": "paid",
        "forwarded_client_hops": 2,
        "quota_hash_secret": "t",
    }
    assert Settings.model_validate(prod).rate_limit_on is True
