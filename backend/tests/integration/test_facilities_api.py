"""GET /facilities 통합 테스트 + 시설 저장(upsert·삭제·법정동 판정)."""

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import get_session
from app.domain.facilities import FacilityKind, FacilityRecord, FacilitySource
from app.domain.housing import RegionLevel
from app.main import create_app
from app.models import Facility, Region
from app.repositories import facilities as repo

BBOX = "127.33,36.34,127.37,36.37"


@pytest.fixture
async def client(session: AsyncSession) -> AsyncIterator[AsyncClient]:
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def rec(
    sid: str, kind: FacilityKind, category: str, lng: float | None, lat: float | None
) -> FacilityRecord:
    return FacilityRecord(
        kind=kind,
        category=category,
        name=f"시설{sid}",
        address="대전광역시 유성구",
        lng=lng,
        lat=lat,
        source=FacilitySource.SCHOOL_STD,
        source_id=sid,
        source_date=None,
    )


async def seed(session: AsyncSession) -> None:
    await repo.upsert(
        session,
        [
            rec("a", FacilityKind.SCHOOL, "초등학교", 127.35, 36.35),
            rec("b", FacilityKind.HOSPITAL, "종합병원", 127.36, 36.36),
            rec("c", FacilityKind.SCHOOL, "중학교", 127.50, 36.50),  # 범위 밖
            rec("d", FacilityKind.SCHOOL, "고등학교", None, None),  # 좌표 없음
        ],
    )
    await session.flush()


async def test_markers_filter_by_bbox_and_kind(session: AsyncSession, client: AsyncClient) -> None:
    await seed(session)

    r = await client.get("/facilities", params={"bbox": BBOX, "kinds": ["school"]})
    assert r.status_code == 200
    body = r.json()
    assert [i["name"] for i in body["items"]] == ["시설a"]
    assert body["items"][0] | {"id": 0} == {
        "id": 0,
        "kind": "school",
        "category": "초등학교",
        "name": "시설a",
        "lng": 127.35,
        "lat": 36.35,
    }

    r = await client.get(
        "/facilities", params=[("bbox", BBOX), ("kinds", "school"), ("kinds", "hospital")]
    )
    assert sorted(i["name"] for i in r.json()["items"]) == ["시설a", "시설b"]


async def test_bad_requests(client: AsyncClient) -> None:
    assert (await client.get("/facilities", params={"bbox": BBOX})).status_code == 422  # kinds 필수
    assert (
        await client.get("/facilities", params={"bbox": "126,36,128,38", "kinds": "school"})
    ).status_code == 422  # 너무 넓음
    assert (
        await client.get("/facilities", params={"bbox": BBOX, "kinds": "pharmacy"})
    ).status_code == 422  # 없는 종류


async def test_upsert_updates_and_delete_missing(session: AsyncSession) -> None:
    await seed(session)
    await repo.upsert(session, [rec("a", FacilityKind.SCHOOL, "초등학교", 127.351, 36.351)])
    await session.flush()
    count = await session.scalar(select(func.count()).select_from(Facility))
    assert count == 4  # 같은 (source, source_id)는 새로 넣지 않고 갱신

    removed = await repo.delete_missing(session, FacilitySource.SCHOOL_STD, {"a", "b"})
    assert removed == 2
    names = (await session.scalars(select(Facility.name).order_by(Facility.name))).all()
    assert names == ["시설a", "시설b"]


async def test_region_code_is_assigned_from_boundary(session: AsyncSession) -> None:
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
    await seed(session)

    assert await repo.assign_region_codes(session) == 1
    code = await session.scalar(select(Facility.region_code).where(Facility.source_id == "a"))
    assert code == "3020011100"


async def test_tm_coordinates_are_transformed_to_wgs84(session: AsyncSession) -> None:
    store = FacilityRecord(
        kind=FacilityKind.STORE,
        category="백화점",
        name="롯데백화점 청량리점",
        address=None,
        lng=203917.4627,
        lat=452951.9985,
        source=FacilitySource.LARGE_STORE,
        source_id="s1",
        source_date=None,
        srid=5174,
    )
    await repo.upsert(session, [store])
    await session.flush()
    lng, lat = (
        await session.execute(
            select(func.ST_X(Facility.location), func.ST_Y(Facility.location)).where(
                Facility.source_id == "s1"
            )
        )
    ).one()
    # OpenStreetMap 위치와 수십 m 안: 측지 기준 보정이 들어간 변환(보정이 없으면 127.0472, 37.5761)
    assert lng == pytest.approx(127.0451, abs=0.0005)
    assert lat == pytest.approx(37.5789, abs=0.0005)


async def test_long_hospital_id_fits(session: AsyncSession) -> None:
    # 실제 심평원 요양기호(ykiho)는 80자다(2026-11-19). 64자 칸에서는 저장이 실패했다
    ykiho = "JDQ4MTYyMiM1MSMkMSMkMCMkODkkMzgxMzUxIzExIyQxIyQzIyQ3OSQzNjEwMDIjODEjJDEjJDIjJDgz"
    assert len(ykiho) == 80
    record = FacilityRecord(
        kind=FacilityKind.HOSPITAL,
        category="상급종합병원",
        name="가톨릭대학교 성빈센트병원",
        address=None,
        lng=127.0274271,
        lat=37.2779855,
        source=FacilitySource.HIRA,
        source_id=ykiho,
        source_date=None,
    )
    assert await repo.upsert(session, [record]) == 1
    await session.flush()
