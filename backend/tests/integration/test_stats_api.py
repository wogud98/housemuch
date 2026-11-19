"""GET /stats 통합 테스트: 실제 앱 + 테스트 DB."""

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import get_session
from app.domain.housing import HousingType, RegionLevel
from app.main import create_app
from app.models import PriceStat


def stat(
    code: str, level: RegionLevel, htype: HousingType, *, ym: str = "202610", **kw: object
) -> PriceStat:
    values: dict[str, object] = {
        "period_months": 3, "n": 10, "median_price_krw": 500_000_000,
        "median_per_m2": 6_000_000, "cv": 0.1, "min_price_krw": 1, "max_price_krw": 2,
    }  # fmt: skip
    values.update(kw)
    return PriceStat(region_code=code, level=level, housing_type=htype, base_ym=ym, **values)


@pytest.fixture
async def client(session: AsyncSession) -> AsyncIterator[AsyncClient]:
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session  # 테스트 트랜잭션 세션을 그대로 쓴다(끝나면 되돌림)

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def test_returns_values_and_breaks_for_level_and_type(
    client: AsyncClient, session: AsyncSession
) -> None:
    for i in range(10):
        session.add(
            stat(
                # 3020001000, 3020002000, ... (시·군·구 코드 3020000000과 겹치지 않게)
                f"30200{(i + 1) * 10:03d}00",
                RegionLevel.DONG,
                HousingType.APARTMENT,
                median_per_m2=1_000_000 * (i + 1),
            )
        )
    session.add(
        stat("3020000000", RegionLevel.SIGUNGU, HousingType.APARTMENT)
    )  # 다른 단계: 제외돼야 함
    session.add(
        stat(
            "3020001100",
            RegionLevel.DONG,
            HousingType.APARTMENT,
            median_per_m2=None,
            median_price_krw=None,
            n=2,
        )
    )
    await session.flush()

    r = await client.get(
        "/stats", params={"level": "dong", "type": "apartment", "base_ym": "202610"}
    )

    assert r.status_code == 200
    body = r.json()
    assert body["metric"] == "median_per_m2"
    assert len(body["items"]) == 11
    assert len(body["breaks"]) == 6
    insufficient = next(i for i in body["items"] if i["code"] == "3020001100")
    assert insufficient["value"] is None  # 데이터 부족 → 색칠 안 함
    assert r.headers["cache-control"] == "public, max-age=600"


async def test_detached_uses_median_price(client: AsyncClient, session: AsyncSession) -> None:
    session.add(
        stat(
            "3000000000",
            RegionLevel.SIDO,
            HousingType.DETACHED,
            median_per_m2=None,
            median_price_krw=700_000_000,
        )
    )
    await session.flush()

    body = (
        await client.get(
            "/stats", params={"level": "sido", "type": "detached", "base_ym": "202610"}
        )
    ).json()

    assert body["metric"] == "median_price_krw"
    assert body["items"][0]["value"] == 700_000_000


async def test_defaults_to_latest_month_before_this_month(
    client: AsyncClient, session: AsyncSession
) -> None:
    # 미래 달(2099-12)은 "이번 달 이후"라 기본값이 될 수 없다 → 그 전의 가장 최근 달
    session.add(stat("3000000000", RegionLevel.SIDO, HousingType.APARTMENT, ym="202609"))
    session.add(stat("3000000000", RegionLevel.SIDO, HousingType.APARTMENT, ym="209912"))
    await session.flush()

    body = (await client.get("/stats")).json()

    assert body["base_ym"] == "202609"


async def test_empty_database_returns_404(client: AsyncClient) -> None:
    r = await client.get("/stats")
    assert r.status_code == 404


@pytest.mark.parametrize(
    "params", [{"level": "ri"}, {"type": "castle"}, {"base_ym": "2026-10"}, {"base_ym": "20261"}]
)
async def test_invalid_parameters_are_rejected(client: AsyncClient, params: dict[str, str]) -> None:
    r = await client.get("/stats", params=params)
    assert r.status_code == 422


async def test_cors_allows_only_configured_origin(
    client: AsyncClient, session: AsyncSession
) -> None:
    session.add(stat("3000000000", RegionLevel.SIDO, HousingType.APARTMENT))
    await session.flush()

    allowed = await client.get("/stats", headers={"Origin": "http://localhost:3000"})
    other = await client.get("/stats", headers={"Origin": "https://evil.example"})

    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "access-control-allow-origin" not in other.headers
