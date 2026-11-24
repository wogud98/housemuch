"""단지 좌표 변환: 주소 만들기, 응답 해석, 일시적 오류 재시도."""

import json

import httpx
import pytest

from app.clients.vworld import VworldClient, VworldError, geocode_parcel, parse_geocode_response
from app.domain.geocoding import facility_address, parcel_address
from app.services import geocoding


def test_parcel_address() -> None:
    assert parcel_address("대전광역시 유성구 용계동", " 701 ") == "대전광역시 유성구 용계동 701"
    assert parcel_address("대전광역시 유성구 죽동", "6**") is None  # 가려진 지번
    assert parcel_address("대전광역시 유성구 죽동", "") is None


def test_parse_ok_not_found_and_error() -> None:
    ok = {"response": {"status": "OK", "result": {"point": {"x": "127.33", "y": "36.32"}}}}
    assert parse_geocode_response(json.dumps(ok)) == (127.33, 36.32)
    assert parse_geocode_response(json.dumps({"response": {"status": "NOT_FOUND"}})) is None
    err = {"response": {"status": "ERROR", "error": {"code": "OVER_REQUEST_LIMIT", "text": "한도"}}}
    with pytest.raises(VworldError, match="OVER_REQUEST_LIMIT"):
        parse_geocode_response(json.dumps(err))


async def test_network_error_is_retried_then_succeeds(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(geocoding, "RETRY_WAIT_S", 0)
    calls = {"n": 0}
    ok = json.dumps({"response": {"status": "OK", "result": {"point": {"x": "1", "y": "2"}}}})

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] < 3:
            raise httpx.RemoteProtocolError("Server disconnected")  # 실제로 겪은 오류
        return httpx.Response(200, text=ok)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        result = await geocoding.geocode_with_retry(VworldClient("secret-key", http), "주소 1")

    assert result == (1.0, 2.0) and calls["n"] == 3


async def test_network_error_gives_up_after_retries(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(geocoding, "RETRY_WAIT_S", 0)
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        raise httpx.ConnectError("down")

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        with pytest.raises(VworldError):
            await geocoding.geocode_with_retry(VworldClient("secret-key", http), "주소 1")
    assert calls["n"] == geocoding.RETRIES + 1


async def test_api_error_is_not_retried(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(geocoding, "RETRY_WAIT_S", 0)
    calls = {"n": 0}
    err = json.dumps({"response": {"status": "ERROR", "error": {"code": "OVER_REQUEST_LIMIT"}}})

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(200, text=err)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        with pytest.raises(VworldError, match="OVER_REQUEST_LIMIT"):
            await geocoding.geocode_with_retry(VworldClient("secret-key", http), "주소 1")
    assert calls["n"] == 1  # 한도 초과는 다시 해도 소용없어 바로 멈춘다


async def test_geocoder_error_message_has_no_key() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"cannot connect {request.url}")

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        with pytest.raises(VworldError) as info:
            await geocode_parcel(VworldClient("secret-key", http), "주소 1")
    assert "secret-key" not in str(info.value) and info.value.__cause__ is None


async def test_server_5xx_is_retried(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(geocoding, "RETRY_WAIT_S", 0)
    calls = {"n": 0}
    ok = json.dumps({"response": {"status": "OK", "result": {"point": {"x": "1", "y": "2"}}}})

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return (
            httpx.Response(502, text="<html>Bad Gateway</html>")
            if calls["n"] == 1
            else httpx.Response(200, text=ok)
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        result = await geocoding.geocode_with_retry(VworldClient("secret-key", http), "주소 1")
    assert result == (1.0, 2.0) and calls["n"] == 2


async def test_rate_limiter_spaces_out_requests() -> None:
    import asyncio

    limiter = geocoding.RateLimiter(per_second=50)  # 간격 20ms
    loop = asyncio.get_running_loop()
    start = loop.time()
    await asyncio.gather(*(limiter.wait() for _ in range(6)))
    # 6번째 요청은 5번의 간격(약 100ms) 뒤에 시작한다
    assert loop.time() - start >= 0.09


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (
            "전북특별자치도 익산시 왕궁면 동촌리 113-4 일원(범창산업 산업유통형 지구단위계획구역 B1블럭)",
            ("parcel", "전북특별자치도 익산시 왕궁면 동촌리 113-4"),
        ),
        (
            "서울특별시 은평구 은평터널로 27 (수색동, DMC아트포레자이)",
            ("road", "서울특별시 은평구 은평터널로 27"),
        ),
        ("인천광역시 서해구 청라동 6-16 등 2필지", ("parcel", "인천광역시 서해구 청라동 6-16")),
        (
            "서울특별시 광진구 아차산로 402, 판매시설 지하1층 (자양동)",
            ("road", "서울특별시 광진구 아차산로 402"),
        ),
        ("경기도 의정부시 산곡동 773", ("parcel", "경기도 의정부시 산곡동 773")),
        ("부산광역시 강서구 대저2동 에코델타시티 특별계획구역2 C5(유통판매시설용지)", None),
        (None, None),
    ],
)
def test_facility_address_keeps_only_up_to_the_number(
    raw: str | None, expected: tuple[str, str] | None
) -> None:
    assert facility_address(raw) == expected
