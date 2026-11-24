"""GET /regions/{code} 통합 테스트: 동네 상세(추이, 최근 거래, 최고·최저)."""

from collections.abc import AsyncIterator
from datetime import date
from decimal import Decimal

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import get_session
from app.domain.housing import HousingType, RegionLevel
from app.domain.trade_parsing import DealKind
from app.main import create_app
from app.models import PriceStat, Region, Trade
from app.services.regions import build_all_outlines

SIGUNGU, DONG = "3020000000", "3020011100"  # 대전 유성구, 봉명동


@pytest.fixture
async def client(session: AsyncSession) -> AsyncIterator[AsyncClient]:
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def seed(session: AsyncSession) -> None:
    session.add(
        Region(code="3000000000", level=RegionLevel.SIDO, name="대전광역시", full_name="대전광역시")
    )
    await session.flush()
    session.add(
        Region(
            code=SIGUNGU,
            level=RegionLevel.SIGUNGU,
            name="유성구",
            full_name="대전광역시 유성구",
            parent_code="3000000000",
        )
    )
    await session.flush()
    session.add(
        Region(
            code=DONG,
            level=RegionLevel.DONG,
            name="봉명동",
            full_name="대전광역시 유성구 봉명동",
            parent_code=SIGUNGU,
        )
    )
    for i, ym in enumerate(["209910", "209911", "209912"]):
        session.add(
            PriceStat(
                region_code=DONG,
                housing_type=HousingType.APARTMENT,
                base_ym=ym,
                level=RegionLevel.DONG,
                period_months=3,
                n=10 + i,
                median_price_krw=400_000_000,
                median_per_m2=5_000_000 + i * 100_000,
                cv=Decimal("0.5"),
                min_price_krw=100_000_000,
                max_price_krw=900_000_000,
            )
        )
    for d, price, canceled in [
        (5, 500_000_000, False),
        (6, 999_000_000, True),
        (7, 450_000_000, False),
    ]:
        session.add(
            Trade(
                dedup_key=f"t{d}",
                housing_type=HousingType.APARTMENT,
                region_code=DONG,
                deal_date=date(2099, 12, d),
                price_krw=price,
                area_m2=Decimal("84.00"),
                floor=10,
                deal_kind=DealKind.BROKERED,
                canceled=canceled,
            )
        )
    await session.flush()  # fmt: skip


async def test_dong_detail_has_trend_latest_and_recent_trades(
    client: AsyncClient, session: AsyncSession
) -> None:
    await seed(session)

    body = (await client.get(f"/regions/{DONG}", params={"type": "apartment"})).json()

    assert body["name"] == "봉명동" and body["level"] == "dong"
    assert [p["base_ym"] for p in body["trend"]] == ["209910", "209911", "209912"]
    assert body["latest"]["base_ym"] == "209912"  # 미래 달뿐이면 가장 최근 달
    assert body["high_dispersion"] is True
    assert body["max_price_krw"] == 900_000_000
    prices = [t["price_krw"] for t in body["recent_trades"]]
    assert prices == [450_000_000, 500_000_000]  # 최신순, 해제 거래(9.99억) 제외
    assert body["recent_trades"][0]["dong_name"] == "봉명동"


async def test_sigungu_detail_includes_trades_of_child_dongs(
    client: AsyncClient, session: AsyncSession
) -> None:
    await seed(session)

    body = (await client.get(f"/regions/{SIGUNGU}")).json()

    assert body["trend"] == []  # 이 테스트는 구 단위 시세를 넣지 않았다
    assert len(body["recent_trades"]) == 2  # 아래 동의 거래가 보인다


async def test_unknown_or_invalid_code(client: AsyncClient, session: AsyncSession) -> None:
    assert (await client.get("/regions/9999999999")).status_code == 404
    assert (await client.get("/regions/30200")).status_code == 422


async def test_outline_returns_boundary_lines(session: AsyncSession, client: AsyncClient) -> None:
    session.add(Region(code="3000000000", level=RegionLevel.SIDO, name="대전", full_name="대전"))
    await session.flush()
    session.add(
        Region(
            code="3020011100",
            level=RegionLevel.DONG,
            name="봉명동",
            full_name="대전광역시 유성구 봉명동",
            parent_code="3000000000",
        )
    )
    await session.flush()
    await session.execute(
        text(
            "UPDATE regions SET geom = ST_Multi(ST_MakeEnvelope(127.34, 36.34, 127.355, 36.355, 4326))"
            " WHERE code = '3020011100'"
        )
    )

    # 아직 미리 계산 전: 그 자리에서 계산해 네 벌을 돌려준다
    r = await client.get("/regions/3020011100/outline")
    assert r.status_code == 200
    body = r.json()
    assert body["code"] == "3020011100"
    assert [(lod["name"], lod["min_zoom"]) for lod in body["lods"]] == [
        ("z0", 0),
        ("z9", 9),
        ("orig", 10),
    ]
    finest = body["lods"][-1]["geometry"]
    assert finest["type"] in ("LineString", "MultiLineString")
    ring = finest["coordinates"] if finest["type"] == "LineString" else finest["coordinates"][0]
    assert ring[0] == ring[-1]  # 닫힌 테두리
    xs = {round(x, 3) for x, _ in ring}
    assert min(xs) == 127.34 and max(xs) == 127.355  # 가장 세밀한 벌은 원본 모양 그대로
    assert "max-age=86400" in r.headers["cache-control"]


async def test_outline_missing_geometry_or_bad_code(
    session: AsyncSession, client: AsyncClient
) -> None:
    session.add(Region(code="3000000000", level=RegionLevel.SIDO, name="대전", full_name="대전"))
    await session.flush()
    assert (await client.get("/regions/3000000000/outline")).status_code == 404  # 경계 없음
    assert (await client.get("/regions/9999999999/outline")).status_code == 404
    assert (await client.get("/regions/abc/outline")).status_code == 422


async def test_outline_is_precomputed_and_islands_merge_when_zoomed_out(
    session: AsyncSession, client: AsyncClient
) -> None:
    session.add(Region(code="4600000000", level=RegionLevel.SIDO, name="전남", full_name="전남"))
    await session.flush()
    session.add(
        Region(
            code="4691000000",
            level=RegionLevel.SIGUNGU,
            name="섬군",
            full_name="전남 섬군",
            parent_code="4600000000",
        )
    )
    await session.flush()
    # 아주 가까운 섬 두 개(약 90m 떨어짐): 합쳐도 바다를 거의 감싸지 않아 축소 때 한 덩어리로.
    # 멀리 떨어진 섬(바다까지 감싸 면적이 1.25배 넘게 커짐)은 섬마다 그린다: test_outlines_db.py
    await session.execute(
        text(
            "UPDATE regions SET geom = ST_Multi(ST_Union("
            "ST_MakeEnvelope(126.000, 34.800, 126.010, 34.810, 4326),"
            "ST_MakeEnvelope(126.011, 34.800, 126.021, 34.810, 4326)))"
            " WHERE code = '4691000000'"
        )
    )
    built = await build_all_outlines(session)
    assert built >= 1
    stored = await session.scalar(text("SELECT outline FROM regions WHERE code = '4691000000'"))
    assert set(stored) == {"z0", "z9", "orig"}  # 미리 계산해 저장

    lods = {
        lod["name"]: lod["geometry"]
        for lod in (await client.get("/regions/4691000000/outline")).json()["lods"]
    }
    # 축소용: 가까운 섬이 하나로 합쳐져 바깥 선 하나 / 원본(확대): 섬마다 원래 경계
    assert lods["z0"]["type"] == "LineString"
    assert lods["orig"]["type"] == "MultiLineString" and len(lods["orig"]["coordinates"]) == 2


async def test_outline_single_lod(session: AsyncSession, client: AsyncClient) -> None:
    session.add(Region(code="3000000000", level=RegionLevel.SIDO, name="대전", full_name="대전"))
    await session.flush()
    await session.execute(
        text(
            "UPDATE regions SET geom = ST_Multi(ST_MakeEnvelope(127.30, 36.30, 127.40, 36.40, 4326))"
            " WHERE code = '3000000000'"
        )
    )
    r = await client.get("/regions/3000000000/outline", params={"lod": "z9"})
    assert r.status_code == 200
    assert [lod["name"] for lod in r.json()["lods"]] == ["z9"]  # 필요한 한 벌만
    assert (
        await client.get("/regions/3000000000/outline", params={"lod": "zz"})
    ).status_code == 422
