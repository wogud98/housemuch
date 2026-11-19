"""브이월드 경계: 실제 응답 형식(축소 샘플)과 가짜 서버로 파싱·코드 변환·페이지·키 보호를 검증한다."""

import json
from pathlib import Path

import httpx
import pytest

from app.clients.vworld import LAYERS, VworldClient, VworldError, parse_feature_response
from app.domain.boundaries import ZOOM_RANGE, to_region_code, to_tile_feature
from app.domain.housing import RegionLevel

SAMPLE = (
    Path(__file__).resolve().parents[1] / "fixtures" / "vworld" / "emd_sample.json"
).read_text()
SECRET = "vworld-secret-key"


def page_body(features: int, total_pages: int) -> str:
    feats = [
        {"type": "Feature", "geometry": {"type": "MultiPolygon", "coordinates": []},
         "properties": {"emd_cd": f"302001{i:02d}", "full_nm": f"동{i}"}}
        for i in range(features)
    ]  # fmt: skip
    return json.dumps(
        {"response": {"status": "OK", "page": {"total": str(total_pages)},
                      "result": {"featureCollection": {"features": feats}}}}
    )  # fmt: skip


def test_real_sample_is_parsed_and_converted() -> None:
    page = parse_feature_response(SAMPLE)
    layer = LAYERS[RegionLevel.DONG]
    tile = to_tile_feature(
        page.features[0],
        level=RegionLevel.DONG,
        code_field=layer.code_field,
        name_field=layer.name_field,
    )
    assert tile["properties"] == {
        "code": "3020011500",
        "name": "대전광역시 유성구 상대동",
        "level": "dong",
    }
    assert tile["geometry"]["type"] == "MultiPolygon"
    assert tile["tippecanoe"] == {"layer": "regions", "minzoom": 9, "maxzoom": 13}


@pytest.mark.parametrize(
    ("raw", "code"), [("11", "1100000000"), ("30200", "3020000000"), ("30200115", "3020011500")]
)
def test_codes_are_padded_to_ten_digits(raw: str, code: str) -> None:
    assert to_region_code(raw) == code


@pytest.mark.parametrize("bad", ["", "abc", "12345678901"])
def test_invalid_codes_are_rejected(bad: str) -> None:
    with pytest.raises(ValueError):
        to_region_code(bad)


def test_zoom_ranges_overlap_so_levels_never_leave_a_gap() -> None:
    order = [RegionLevel.SIDO, RegionLevel.SIGUNGU, RegionLevel.DONG]
    for upper, lower in zip(order, order[1:], strict=False):
        assert ZOOM_RANGE[lower][0] <= ZOOM_RANGE[upper][1]


def test_not_found_is_empty_not_error() -> None:
    page = parse_feature_response(json.dumps({"response": {"status": "NOT_FOUND"}}))
    assert page.features == [] and page.total_pages == 0


async def test_pages_are_followed_and_key_is_sent() -> None:
    seen: list[dict[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        params = dict(request.url.params)
        seen.append(params)
        return httpx.Response(200, text=page_body(2, total_pages=3))

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        feats = [
            f async for f in VworldClient(SECRET, http).iter_features(LAYERS[RegionLevel.DONG], "3")
        ]

    assert len(feats) == 6 and [p["page"] for p in seen] == ["1", "2", "3"]
    assert seen[0]["attrFilter"] == "emd_cd:like:3"
    assert seen[0]["crs"] == "EPSG:4326"
    assert seen[0]["key"] == SECRET


async def test_errors_do_not_contain_key() -> None:
    def denied(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            text=json.dumps(
                {
                    "response": {
                        "status": "ERROR",
                        "error": {"code": "INCORRECT_KEY", "text": "인증키 오류"},
                    }
                }
            ),
        )

    def broken(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"cannot connect {request.url}")

    for handler, expected in ((denied, "INCORRECT_KEY"), (broken, "ConnectError")):
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            with pytest.raises(VworldError) as info:
                await VworldClient(SECRET, http).fetch_page(LAYERS[RegionLevel.SIDO], "1", 1)
        assert expected in str(info.value)
        assert SECRET not in str(info.value)
        assert info.value.__cause__ is None
