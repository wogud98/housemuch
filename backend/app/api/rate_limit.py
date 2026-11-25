"""IP별 분당 요청 횟수 제한(ASGI 미들웨어, Redis 카운터). 규칙은 domain/rate_limit.py.

- 넘으면 429와 Retry-After. Redis가 안 되면 막지 않고 통과시킨다(제한 기능 때문에 서비스가 멈추지 않게).
- 상담 답(SSE 스트림)을 건드리지 않게 응답은 그대로 흘려보낸다(BaseHTTPMiddleware를 쓰지 않음).
"""

import json
import logging
import time
from typing import Any

from starlette.types import ASGIApp, Receive, Scope, Send

from app.db.redis import redis_dep
from app.domain.rate_limit import bucket_for, client_ip

logger = logging.getLogger(__name__)
WINDOW_S = 60


class RateLimitMiddleware:
    def __init__(self, app: ASGIApp, *, enabled: bool, hops: int) -> None:
        self.app = app
        self.enabled = enabled
        self.hops = hops  # 진짜 접속 IP 위치(X-Forwarded-For 오른쪽에서 몇 번째)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if not self.enabled or scope["type"] != "http" or scope.get("method") == "OPTIONS":
            await self.app(scope, receive, send)
            return
        bucket = bucket_for(scope.get("path", ""))
        if bucket is None:
            await self.app(scope, receive, send)
            return
        headers = {k.decode("latin-1"): v.decode("latin-1") for k, v in scope.get("headers", [])}
        client = scope.get("client")
        peer = str(client[0]) if client else None
        ip = client_ip(headers.get("x-forwarded-for"), peer, self.hops)
        window = int(time.time()) // WINDOW_S
        key = f"rl:{bucket.name}:{ip}:{window}"
        try:
            kv = await _kv(scope)
            used = int(await kv.incr(key))
            if used == 1:
                await kv.expire(key, WINDOW_S * 2)
        except Exception as e:  # Redis 장애: 막지 않는다
            logger.warning("요청 제한 확인 실패(통과시킴): %s", type(e).__name__)
            await self.app(scope, receive, send)
            return
        if used > bucket.per_minute:
            retry = WINDOW_S - int(time.time()) % WINDOW_S
            body = json.dumps(
                {"detail": "요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요."}, ensure_ascii=False
            ).encode()
            await send(
                {
                    "type": "http.response.start",
                    "status": 429,
                    "headers": [
                        (b"content-type", b"application/json; charset=utf-8"),
                        (b"retry-after", str(retry).encode()),
                        (b"cache-control", b"no-store"),
                    ],
                }
            )
            await send({"type": "http.response.body", "body": body})
            return
        await self.app(scope, receive, send)


async def _kv(scope: Scope) -> Any:
    """테스트가 redis_dep를 가짜로 바꿔 끼웠으면 그것을 쓴다(의존성과 같은 Redis)."""
    app = scope.get("app")
    override = getattr(app, "dependency_overrides", {}).get(redis_dep) if app else None
    return await (override or redis_dep)()
