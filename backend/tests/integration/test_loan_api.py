"""POST /loan/estimate: 규칙 파일로 계산하고, 결과는 캐시하지 않는다."""

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    # 계산 API는 DB를 쓰지 않는다
    app = create_app(Settings())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def test_estimate_seoul_defaults(client: AsyncClient) -> None:
    r = await client.post(
        "/loan/estimate",
        json={"region_code": "1117010100", "savings": 300_000_000, "annual_income": 70_000_000},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["area"] == "regulated" and body["area_name"] == "서울특별시 전역"
    assert body["max_price"] == 500_000_000 and body["binding"] == "ltv"
    assert body["product"] == "variable" and body["years"] == 30 and body["rate"] == 0.04
    assert body["rate_note"]  # 기본 금리는 임시값이라는 근거를 함께
    assert body["sources"] and all(s["url"].startswith("https://") for s in body["sources"])
    assert r.headers["cache-control"] == "no-store"


async def test_estimate_low_income_household_head(client: AsyncClient) -> None:
    """집 없는 세대주라고 알리면 서민·실수요자 단계(규제지역 LTV 60%)로, 알리지 않으면 기본 40%."""
    base = {"region_code": "1117010100", "savings": 200_000_000, "annual_income": 80_000_000}
    head = (
        await client.post("/loan/estimate", json={**base, "no_home_household_head": True})
    ).json()
    plain = (await client.post("/loan/estimate", json=base)).json()
    assert head["ltv_rate"] == 0.6 and head["max_price"] == 500_000_000
    assert plain["ltv_rate"] == 0.4 and plain["max_price"] < head["max_price"]


async def test_estimate_local_has_provisional_note(client: AsyncClient) -> None:
    r = await client.post(
        "/loan/estimate",
        json={
            "region_code": "2611010100",
            "savings": 100_000_000,
            "annual_income": 30_000_000,
            "other_monthly_payment": 200_000,
            "rate": 0.045,
            "product": "mixed_5y",
            "years": 40,
            "buyer": "first_home",
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["area"] == "local" and body["stress_rate"] == 0.0045  # 0.75% x 60%
    assert body["rate_note"] is None  # 사용자가 금리를 줬으니
    assert any("예고" in n for n in body["notes"])


async def test_estimate_validation(client: AsyncClient) -> None:
    bad = [
        {"region_code": "11", "savings": 0, "annual_income": 0},
        {"region_code": "1117010100", "savings": -1, "annual_income": 0},
        {"region_code": "1117010100", "savings": 0, "annual_income": 0, "years": 25},
        {"region_code": "1117010100", "savings": 0, "annual_income": 0, "product": "fixed"},
    ]
    for payload in bad:
        assert (await client.post("/loan/estimate", json=payload)).status_code == 422


async def test_browser_preflight_allows_post(client: AsyncClient) -> None:
    # 프론트엔드(다른 출처)에서 JSON으로 POST하려면 사전 요청(OPTIONS)이 통과해야 한다
    r = await client.options(
        "/loan/estimate",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert r.status_code == 200
    assert "POST" in r.headers["access-control-allow-methods"]


async def test_default_rate_from_bank_of_korea(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 키가 있으면 한국은행 평균 금리를 기본 금리로(12시간 저장). 여기서는 받은 값을 흉내 낸다
    from app.services import loan as loan_service

    async def fake(defaults: dict[str, object]) -> tuple[float, str]:
        return 0.0488, "한국은행 예금은행 주택담보대출 평균 금리(신규취급액, 2026년 9월)"

    monkeypatch.setattr(loan_service, "default_rate", fake)
    r = await client.post(
        "/loan/estimate",
        json={"region_code": "1117010100", "savings": 300_000_000, "annual_income": 70_000_000},
    )
    body = r.json()
    assert body["rate"] == 0.0488 and "한국은행" in body["rate_note"]


KNOWN_SITUATION = {
    "home": "no_home",
    "household_head": True,
    "under30_single_head": False,
    "net_assets_ok": True,
    "house_type": "apartment",
    "area_m2": 84,
}


async def test_options_newborn_beats_bank_in_seoul(client: AsyncClient) -> None:
    """서울, 모은 돈 2억, 소득 1억, 신생아: 은행은 LTV 40%(소득 9천만 초과라 서민·실수요자 아님) → 약 3.33억,
    신생아 특례는 방공제 5,500만원을 빼고 LTV 70% → 약 4.83억이 가장 유리."""
    body = {
        "region_code": "1117010100",
        "savings": 200_000_000,
        "annual_income": 100_000_000,
        "situation": {**KNOWN_SITUATION, "newborn": True, "dual_income": False},
    }
    r = await client.post("/loan/options", json=body)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    data = r.json()
    assert data["bank"]["ltv_rate"] == 0.4 and data["bank"]["max_price"] < 340_000_000
    newborn = next(p for p in data["policy"] if p["key"] == "newborn")
    assert newborn["status"] == "ok" and newborn["max_price"] == 483_330_000
    assert data["best"] == "newborn"
    assert all(s["url"].startswith("https://") for s in newborn["sources"])


async def test_options_owner_gets_note_not_numbers(client: AsyncClient) -> None:
    body = {
        "region_code": "1117010100",
        "savings": 200_000_000,
        "annual_income": 60_000_000,
        "situation": {**KNOWN_SITUATION, "home": "one_home"},
    }
    data = (await client.post("/loan/options", json=body)).json()
    assert data["bank"] is None and "LTV 0%" in data["bank_note"]
    assert data["policy"] and all(p["status"] == "no" for p in data["policy"])
    assert data["best"] is None


async def test_options_unknown_situation_is_not_counted_as_best(client: AsyncClient) -> None:
    body = {"region_code": "2611010100", "savings": 100_000_000, "annual_income": 50_000_000}
    data = (await client.post("/loan/options", json=body)).json()
    assert any(p["status"] == "check" for p in data["policy"])  # 세대주·순자산 등을 모름
    assert data["best"] == "bank"  # 확인 필요(check)는 '가장 유리'에서 뺀다


async def test_options_validation(client: AsyncClient) -> None:
    bad = {
        "region_code": "1117010100",
        "savings": 1,
        "annual_income": 1,
        "situation": {"children": -1},
    }
    assert (await client.post("/loan/options", json=bad)).status_code == 422


async def test_options_zero_budget_has_no_best(client: AsyncClient) -> None:
    # 모은 돈·소득이 0이면 모두 0원: 0원을 '가장 유리'로 보여 주지 않는다
    body = {"region_code": "2611010100", "savings": 0, "annual_income": 0}
    data = (await client.post("/loan/options", json=body)).json()
    assert data["best"] is None
