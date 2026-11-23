"""ECOS 클라이언트: 가장 최근 달 값, 실패 시 키가 예외에 남지 않음."""

from collections.abc import Callable

import httpx
import pytest

from app.clients.ecos import EcosError, latest_monthly


def _client(handler: Callable[[httpx.Request], httpx.Response]) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_latest_month_value() -> None:
    def handler(req: httpx.Request) -> httpx.Response:
        assert "/121Y006/M/202604/202611/BECBLA0302" in req.url.path
        rows = [
            {"TIME": "202608", "DATA_VALUE": "4.66"},
            {"TIME": "202609", "DATA_VALUE": "4.88"},
            {"TIME": "202607", "DATA_VALUE": "4.48"},
        ]
        return httpx.Response(200, json={"StatisticSearch": {"row": rows}})

    async with _client(handler) as http:
        v = await latest_monthly(http, "KEY", "121Y006", "BECBLA0302", "202604", "202611")
    assert (v.ym, v.value) == ("202609", 4.88)


async def test_errors_hide_key() -> None:
    def handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(500)

    async with _client(handler) as http:
        with pytest.raises(EcosError) as e:
            await latest_monthly(http, "SECRET-KEY", "121Y006", "BECBLA0302", "202604", "202611")
    assert "SECRET-KEY" not in str(e.value) and e.value.__cause__ is None

    def empty(req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"RESULT": {"CODE": "INFO-200"}})

    async with _client(empty) as http:
        with pytest.raises(EcosError):
            await latest_monthly(http, "K", "121Y006", "BECBLA0302", "202604", "202611")
