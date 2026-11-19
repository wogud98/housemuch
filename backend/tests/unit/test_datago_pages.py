"""JSON 목록형 API 페이지 넘기기 테스트 (DatagoClient.iter_json_pages) — 가짜 HTTP 응답 사용."""

import json

import httpx
import pytest

from app.clients.datago import DatagoClient, DatagoError

KEY = "secret-key-123"


def page_body(items: list[dict[str, int]], total: int) -> str:
    return json.dumps(
        {"header": {"resultCode": "00"}, "body": {"items": items, "totalCount": total}}
    )


def client_for(handler: httpx.MockTransport) -> DatagoClient:
    return DatagoClient(KEY, httpx.AsyncClient(transport=handler))


async def collect(client: DatagoClient) -> list[int]:
    got: list[int] = []
    async for page in client.iter_json_pages(
        "https://x/api", {"type": "json"}, "test", rows=2, retries=0
    ):
        got += [i["a"] for i in page.items]
    return got


async def test_reads_all_pages_until_total() -> None:
    pages = {1: [{"a": 1}, {"a": 2}], 2: [{"a": 3}]}

    def handle(request: httpx.Request) -> httpx.Response:
        n = int(request.url.params["pageNo"])
        return httpx.Response(200, text=page_body(pages[n], 3))

    assert await collect(client_for(httpx.MockTransport(handle))) == [1, 2, 3]


async def test_empty_page_before_total_is_an_error() -> None:
    # 전체 5건인데 2쪽이 비어 오면 조용히 끝내지 않는다(수집 쪽이 나머지를 지우지 않게)
    def handle(request: httpx.Request) -> httpx.Response:
        n = int(request.url.params["pageNo"])
        items = [{"a": 1}, {"a": 2}] if n == 1 else []
        return httpx.Response(200, text=page_body(items, 5))

    with pytest.raises(DatagoError, match="2쪽이 비어 있음"):
        await collect(client_for(httpx.MockTransport(handle)))


async def test_network_error_message_does_not_leak_key() -> None:
    def handle(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"failed {request.url}")  # 실제 예외처럼 URL(키 포함)이 들어 있다

    with pytest.raises(DatagoError) as caught:
        await collect(client_for(httpx.MockTransport(handle)))
    assert KEY not in str(caught.value)
    # 원래 예외(키가 든 URL 포함)가 연결되어 traceback에 찍히지 않아야 한다
    err = caught.value
    assert err.__cause__ is None
    assert err.__context__ is None or err.__suppress_context__
