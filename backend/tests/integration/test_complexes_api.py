"""GET /complexes, /complexes/{id} 통합 테스트."""

from collections.abc import AsyncIterator
from datetime import date, timedelta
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
from app.models import Complex, Region, Trade

DONG = "3020011100"
BBOX = "127.33,36.34,127.37,36.37"


@pytest.fixture
async def client(session: AsyncSession) -> AsyncIterator[AsyncClient]:
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def seed(session: AsyncSession) -> tuple[int, int]:
    for code, level, name, full, parent in [
        ("3000000000", RegionLevel.SIDO, "대전광역시", "대전광역시", None),
        ("3020000000", RegionLevel.SIGUNGU, "유성구", "대전광역시 유성구", "3000000000"),
        (DONG, RegionLevel.DONG, "봉명동", "대전광역시 유성구 봉명동", "3020000000"),
    ]:
        session.add(Region(code=code, level=level, name=name, full_name=full, parent_code=parent))
        await session.flush()
    inside = Complex(
        housing_type=HousingType.APARTMENT,
        region_code=DONG,
        name="안쪽아파트",
        jibun="1",
        build_year=2010,
    )
    outside = Complex(
        housing_type=HousingType.APARTMENT, region_code=DONG, name="바깥아파트", jibun="2"
    )
    session.add_all([inside, outside])
    await session.flush()
    await session.execute(
        text(
            "UPDATE complexes SET location = ST_SetSRID(ST_Point(127.35, 36.35), 4326) WHERE id = :i"
        ),
        {"i": inside.id},
    )
    await session.execute(
        text(
            "UPDATE complexes SET location = ST_SetSRID(ST_Point(127.50, 36.50), 4326) WHERE id = :i"
        ),
        {"i": outside.id},
    )
    recent = date.today() - timedelta(days=20)
    for n, (price, canceled) in enumerate(
        [(500_000_000, False), (600_000_000, False), (9_000_000_000, True)]
    ):
        session.add(
            Trade(
                dedup_key=f"c{n}",
                housing_type=HousingType.APARTMENT,
                region_code=DONG,
                complex_id=inside.id,
                deal_date=recent,
                price_krw=price,
                area_m2=Decimal("100.00"),
                floor=5,
                deal_kind=DealKind.BROKERED,
                canceled=canceled,
            )
        )
    session.add(
        Trade(
            dedup_key="o1",
            housing_type=HousingType.APARTMENT,
            region_code=DONG,
            complex_id=outside.id,
            deal_date=recent,
            price_krw=1,
            area_m2=Decimal("10.00"),
            deal_kind=DealKind.BROKERED,
            canceled=False,
        )
    )
    await session.flush()  # fmt: skip
    return inside.id, outside.id


async def test_markers_in_bbox_exclude_canceled(client: AsyncClient, session: AsyncSession) -> None:
    inside_id, _ = await seed(session)

    body = (await client.get("/complexes", params={"bbox": BBOX, "type": "apartment"})).json()

    assert [m["id"] for m in body["items"]] == [inside_id]  # 범위 밖 단지는 빠진다
    marker = body["items"][0]
    assert marker["n"] == 2  # 해제 거래(90억) 제외
    assert marker["median_per_m2"] == 5_500_000  # (500만 + 600만)/2 원/㎡
    assert body["truncated"] is False


@pytest.mark.parametrize("bbox", ["126,35,128,37", "127.4,36.3,127.3,36.4", "a,b,c,d", "1,2,3"])
async def test_bad_or_too_wide_bbox_is_rejected(client: AsyncClient, bbox: str) -> None:
    assert (await client.get("/complexes", params={"bbox": bbox})).status_code == 422


async def test_complex_detail(client: AsyncClient, session: AsyncSession) -> None:
    inside_id, _ = await seed(session)

    body = (await client.get(f"/complexes/{inside_id}")).json()

    assert body["name"] == "안쪽아파트" and body["address"] == "대전광역시 유성구 봉명동 1"
    assert body["region_code"] == DONG and body["build_year"] == 2010
    # 마커와 같은 기준: 최근 12개월, 해제 제외 → 2건, ㎡당 550만
    assert body["n"] == 2 and body["median_per_m2"] == 5_500_000
    # 같은 날 거래는 나중에 저장된 것(id가 큰 것)이 먼저. 해제 거래(90억)는 빠진다.
    assert [t["price_krw"] for t in body["trades"]] == [600_000_000, 500_000_000]
    assert (await client.get("/complexes/999999999")).status_code == 404


async def test_trades_carry_previous_price_of_same_area_and_floor(
    client: AsyncClient, session: AsyncSession
) -> None:
    """같은 단지·같은 면적·같은 층의 바로 앞 거래 가격이 붙고(해제 거래는 비교에서 뺌), 유일한 거래는 비어 있다."""
    inside_id, _ = await seed(session)
    # seed: 같은 날 100㎡ 5층 5억(먼저 저장)·6억, 해제 90억. 다른 층 하나를 더한다
    session.add(
        Trade(
            dedup_key="c-other-floor",
            housing_type=HousingType.APARTMENT,
            region_code=DONG,
            complex_id=inside_id,
            deal_date=date.today() - timedelta(days=5),
            price_krw=700_000_000,
            area_m2=Decimal("100.00"),
            floor=9,
            deal_kind=DealKind.BROKERED,
        )
    )
    await session.flush()

    trades = (await client.get(f"/complexes/{inside_id}")).json()["trades"]
    by_price = {t["price_krw"]: t for t in trades}
    assert (
        by_price[600_000_000]["prev_price_krw"] == 500_000_000
    )  # 같은 날이면 먼저 저장된 거래가 앞
    assert by_price[500_000_000]["prev_price_krw"] is None  # 가장 앞 거래
    assert by_price[700_000_000]["prev_price_krw"] is None  # 9층은 하나뿐 → 표시 안 함


async def test_previous_price_only_within_two_years(
    client: AsyncClient, session: AsyncSession
) -> None:
    """앞 거래가 2년보다 오래되면 비교하지 않는다."""
    inside_id, _ = await seed(session)
    for key, days_ago, price in (("old", 365 * 3, 300_000_000), ("new", 1, 800_000_000)):
        session.add(
            Trade(
                dedup_key=f"c-{key}",
                housing_type=HousingType.APARTMENT,
                region_code=DONG,
                complex_id=inside_id,
                deal_date=date.today() - timedelta(days=days_ago),
                price_krw=price,
                area_m2=Decimal("100.00"),
                floor=20,
                deal_kind=DealKind.BROKERED,
            )  # fmt: skip
        )
    await session.flush()
    trades = (await client.get(f"/complexes/{inside_id}")).json()["trades"]
    assert {t["price_krw"]: t["prev_price_krw"] for t in trades}[800_000_000] is None
