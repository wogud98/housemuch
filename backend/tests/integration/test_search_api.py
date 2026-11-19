"""GET /search 통합 테스트."""

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import get_session
from app.domain.housing import HousingType, RegionLevel
from app.main import create_app
from app.models import Complex, Region

SQUARE = (
    "SRID=4326;MULTIPOLYGON(((127.33 36.34,127.36 36.34,127.36 36.36,127.33 36.36,127.33 36.34)))"
)


@pytest.fixture
async def client(session: AsyncSession) -> AsyncIterator[AsyncClient]:
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def seed(session: AsyncSession) -> None:
    rows = [
        ("3000000000", RegionLevel.SIDO, "대전광역시", "대전광역시", None),
        ("3020000000", RegionLevel.SIGUNGU, "유성구", "대전광역시 유성구", "3000000000"),
        ("3020011100", RegionLevel.DONG, "봉명동", "대전광역시 유성구 봉명동", "3020000000"),
        ("3020011121", RegionLevel.RI, "가상리", "대전광역시 유성구 봉명동 가상리", "3020011100"),
    ]
    for code, level, name, full, parent in rows:
        session.add(Region(code=code, level=level, name=name, full_name=full, parent_code=parent))
        await session.flush()
    await session.execute(
        text("UPDATE regions SET geom = ST_GeomFromEWKT(:g) WHERE code = '3020011100'"),
        {"g": SQUARE},
    )
    session.add(
        Complex(
            housing_type=HousingType.APARTMENT,
            region_code="3020011100",
            name="유성 봉명 아파트",
            jibun="1",
        )
    )
    session.add(
        Complex(
            housing_type=HousingType.OFFICETEL, region_code="3020011121", name="유성", jibun="2"
        )
    )
    await session.flush()


async def test_region_search_returns_bbox_and_skips_ri(
    client: AsyncClient, session: AsyncSession
) -> None:
    await seed(session)

    items = (await client.get("/search", params={"q": "봉명"})).json()["items"]

    region = next(i for i in items if i["kind"] == "region")
    assert region["code"] == "3020011100" and region["subtitle"] == "대전광역시 유성구"
    assert region["bbox"] == [127.33, 36.34, 127.36, 36.36]
    assert all(i["level"] != "ri" for i in items)


async def test_complex_search_ignores_spaces_and_points_to_dong(
    client: AsyncClient, session: AsyncSession
) -> None:
    await seed(session)

    items = (await client.get("/search", params={"q": "유성봉명"})).json()["items"]

    assert items[0]["kind"] == "complex" and items[0]["name"] == "유성 봉명 아파트"
    assert items[0]["code"] == "3020011100" and items[0]["housing_type"] == "apartment"


async def test_region_outranks_same_named_complex(
    client: AsyncClient, session: AsyncSession
) -> None:
    await seed(session)

    items = (await client.get("/search", params={"q": "유성"})).json()["items"]

    assert items[0]["name"] == "유성구"  # 단지 "유성"보다 앞
    ri_complex = next(i for i in items if i["name"] == "유성")
    assert ri_complex["code"] == "3020011100"  # 리 단위 단지는 읍·면·동 코드로 이동


@pytest.mark.parametrize("q", ["가", "%", "  "])
async def test_too_short_or_wildcard_query_returns_nothing(
    client: AsyncClient, session: AsyncSession, q: str
) -> None:
    await seed(session)
    assert (await client.get("/search", params={"q": q})).json()["items"] == []
