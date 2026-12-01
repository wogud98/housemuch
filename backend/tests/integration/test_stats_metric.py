"""지도 시세 대표값 고르기(사용자 피드백 2026-12-01: 평당가는 보기 불편 → 화면은 거래가 중위값이 기본, 평당가로 전환)."""

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import get_session
from app.domain.housing import HousingType, RegionLevel
from app.main import create_app
from app.models import PriceStat


@pytest.fixture
async def client(session: AsyncSession) -> AsyncIterator[AsyncClient]:
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def seed(session: AsyncSession) -> None:
    for t in (HousingType.APARTMENT, HousingType.DETACHED):
        session.add(
            PriceStat(
                region_code="1100000000",
                level=RegionLevel.SIDO,
                housing_type=t,
                base_ym="202611",
                period_months=3,
                n=100,
                median_price_krw=1_200_000_000,
                median_per_m2=14_000_000 if t is HousingType.APARTMENT else None,
            )
        )
    await session.flush()


def q(type_: str, metric: str | None = None) -> dict[str, str]:
    params = {"level": "sido", "type": type_, "base_ym": "202611"}
    return {**params, "metric": metric} if metric else params


async def test_metric_param_picks_price_or_per_m2(
    session: AsyncSession, client: AsyncClient
) -> None:
    await seed(session)
    price = (await client.get("/stats", params=q("apartment", "median_price_krw"))).json()
    assert price["metric"] == "median_price_krw" and price["items"][0]["value"] == 1_200_000_000
    per_m2 = (await client.get("/stats", params=q("apartment", "median_per_m2"))).json()
    assert per_m2["metric"] == "median_per_m2" and per_m2["items"][0]["value"] == 14_000_000
    default = (await client.get("/stats", params=q("apartment"))).json()
    assert default["metric"] == "median_per_m2"  # 비우면 예전 기본(아파트는 ㎡당)


async def test_detached_is_always_price(session: AsyncSession, client: AsyncClient) -> None:
    # 단독·다가구는 전용면적이 없어 평당가를 요청해도 거래가 중위값
    await seed(session)
    r = (await client.get("/stats", params=q("detached", "median_per_m2"))).json()
    assert r["metric"] == "median_price_krw" and r["items"][0]["value"] == 1_200_000_000
