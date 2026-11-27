"""GET /loan/regulated-areas: 규칙 파일의 규제지역 목록 + 맞닿은 지역을 합친 바깥 경계."""

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import get_session
from app.domain.housing import RegionLevel
from app.main import create_app
from app.models import Region
from app.services import loan as loan_service


@pytest.fixture
async def client(session: AsyncSession) -> AsyncIterator[AsyncClient]:
    loan_service._regulated_cache.clear()  # 다른 테스트의 결과를 쓰지 않게
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def test_regulated_areas_merge_adjacent_outline(
    session: AsyncSession, client: AsyncClient
) -> None:
    session.add_all(
        [
            Region(code="1100000000", level=RegionLevel.SIDO, name="서울", full_name="서울특별시"),
            Region(code="4100000000", level=RegionLevel.SIDO, name="경기", full_name="경기도"),
        ]
    )
    await session.flush()
    session.add(
        Region(
            code="4129000000",
            level=RegionLevel.SIGUNGU,
            name="과천시",
            full_name="경기도 과천시",
            parent_code="4100000000",
        )
    )
    await session.flush()
    # 서울(왼쪽 네모)과 과천(오른쪽 네모)이 맞닿아 있다 → 합친 바깥선은 고리 하나
    for code, x0 in (("1100000000", 126.9), ("4129000000", 127.0)):
        await session.execute(
            text(
                "UPDATE regions SET geom = ST_Multi(ST_MakeEnvelope(:x0, 37.4, :x1, 37.5, 4326)) WHERE code = :code"
            ),
            {"x0": x0, "x1": x0 + 0.1, "code": code},
        )

    r = await client.get("/loan/regulated-areas")
    assert r.status_code == 200
    body = r.json()
    names = [i["name"] for i in body["items"]]
    assert "서울특별시 전역" in names and "과천시" in names
    seoul = next(i for i in body["items"] if i["name"] == "서울특별시 전역")
    assert "투기과열지구" in seoul["designations"] and seoul["source"]["url"].startswith("https://")
    assert "LTV 40%" in body["ltv_note"]
    # 더 높은 단계도 함께 알린다(40%만 보면 해당하는 사람이 한도를 낮게 오해)
    assert "서민·실수요자 60%" in body["ltv_note"] and "생애최초 70%" in body["ltv_note"]
    outline = body["outline"]
    assert outline["type"] == "LineString"  # 맞닿은 두 지역 사이 선이 없어져 고리 하나
    xs = {round(x, 3) for x, _ in outline["coordinates"]}
    assert min(xs) == 126.9 and max(xs) == 127.1
    assert "max-age=3600" in r.headers["cache-control"]
