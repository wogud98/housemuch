"""DatagoClient: 가짜 HTTP 서버(httpx.MockTransport)로 요청·페이지 나누기·키 보호를 검증한다."""

import logging
from pathlib import Path

import httpx
import pytest

from app.clients.datago import DatagoClient, DatagoError
from app.domain.housing import HousingType

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "datago"
SECRET = "my+secret/key=="  # Decoding 키 모양(+, /, =)
ENCODED_SECRET = "my%2Bsecret%2Fkey%3D%3D"


def page_xml(items: int, total: int) -> str:
    body = "".join(
        f"<item><dealAmount>1,000</dealAmount><umdNm>봉명동</umdNm><n>{i}</n></item>"
        for i in range(items)
    )
    return (
        "<response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header>"
        f"<body><items>{body}</items><totalCount>{total}</totalCount></body></response>"
    )


async def test_pages_are_fetched_until_total_count() -> None:
    seen: list[dict[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        params = dict(request.url.params)
        seen.append(params)
        page = int(params["pageNo"])
        return httpx.Response(200, text=page_xml(items=2 if page < 3 else 1, total=5))

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        client = DatagoClient(SECRET, http, rows=2)
        pages = [p async for p in client.iter_trade_pages(HousingType.APARTMENT, "30200", "202610")]

    assert [p.page for p in pages] == [1, 2, 3]
    assert sum(len(p.items) for p in pages) == 5
    assert seen[0]["LAWD_CD"] == "30200"
    assert seen[0]["DEAL_YMD"] == "202610"
    assert seen[0]["serviceKey"] == SECRET  # 서버에는 원래 키가 그대로 도착한다


@pytest.mark.parametrize("given", [SECRET, ENCODED_SECRET])
async def test_encoding_and_decoding_keys_are_both_accepted(given: str) -> None:
    received: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        received.append(request.url.params["serviceKey"])
        return httpx.Response(200, text=page_xml(items=0, total=0))

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        await DatagoClient(given, http).fetch_trade_page(
            HousingType.APARTMENT, "30200", "202610", 1
        )

    assert received == [SECRET]  # 두 번 인코딩되지 않는다


async def test_403_error_message_does_not_contain_key() -> None:
    xml = (
        "<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</errMsg>"
        "<returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text=xml)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        with pytest.raises(DatagoError) as info:
            await DatagoClient(SECRET, http).fetch_trade_page(
                HousingType.ROW_HOUSE, "30200", "202610", 1
            )

    message = str(info.value)
    assert "HTTP 403" in message and "RTMSDataSvcRHTrade" in message
    assert SECRET not in message and ENCODED_SECRET not in message
    assert info.value.__cause__ is None and info.value.__suppress_context__


async def test_network_error_does_not_leak_url_with_key() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(
            f"cannot connect to {request.url}"
        )  # 실제 예외처럼 URL(키 포함)을 담는다

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        with pytest.raises(DatagoError) as info:
            await DatagoClient(SECRET, http).fetch_trade_page(
                HousingType.APARTMENT, "30200", "202610", 1
            )

    assert "ConnectError" in str(info.value)
    assert "secret" not in str(info.value)
    assert info.value.__cause__ is None and info.value.__suppress_context__


async def test_region_pages_are_parsed() -> None:
    body = (FIXTURES / "stan_regin_cd_30200.json").read_text()

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["type"] == "json"
        return httpx.Response(200, text=body, headers={"content-type": "text/html;charset=UTF-8"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        pages = [p async for p in DatagoClient(SECRET, http).iter_region_pages()]

    assert len(pages) == 1 and len(pages[0].rows) == 54


async def test_request_logs_do_not_contain_key(caplog: pytest.LogCaptureFixture) -> None:
    from app.core.logging import configure_logging

    configure_logging()
    # configure_logging은 루트 핸들러를 바꾸므로 pytest의 로그 수집 핸들러를 다시 붙인다.
    # (안 붙이면 아무 로그도 수집되지 않아 테스트가 항상 통과한다)
    logging.getLogger().addHandler(caplog.handler)
    caplog.set_level("INFO")  # 루트는 INFO. httpx 로거만 WARNING이어야 한다

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text=page_xml(items=0, total=0))

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        await DatagoClient(SECRET, http).fetch_trade_page(
            HousingType.APARTMENT, "30200", "202610", 1
        )

    assert "secret" not in caplog.text
    assert ENCODED_SECRET not in caplog.text
