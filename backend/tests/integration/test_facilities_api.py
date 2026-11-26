"""GET /facilities 통합 테스트 + 시설 저장(upsert·삭제·법정동 판정)."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.datago import JsonPage
from app.clients.kindergarten import KindergartenError
from app.core.config import Settings
from app.db.session import get_session
from app.domain.facilities import FacilityKind, FacilityRecord, FacilitySource
from app.domain.housing import RegionLevel
from app.main import create_app
from app.models import Facility, Region
from app.repositories import facilities as repo
from app.services.facilities_import import import_source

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
        await client.get("/facilities", params={"bbox": BBOX, "kinds": "cafe"})
    ).status_code == 422  # 없는 종류(약국은 2026-11-26부터 있는 종류라 예시를 바꿈)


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


class FakePages:
    """import_source용 가짜 출처: 정해 둔 페이지를 돌려준다."""

    def __init__(self, pages: list[JsonPage]) -> None:
        self.pages = pages

    async def iter_json_pages(
        self,
        url: str,
        params: dict[str, str],
        what: str,
        *,
        rows: int = 100,
        request_timeout: float = 60,
        retries: int = 2,
    ) -> AsyncIterator[JsonPage]:
        for p in self.pages:
            yield p


def school(sid: str, se: str, name: str = "같은학교", lng: str = "127.35") -> dict[str, str]:
    return {
        "schoolId": sid,
        "schoolNm": name,
        "schoolSe": se,
        "operSttus": "운영",
        "latitude": "36.35",
        "longitude": lng,
    }


async def test_import_keeps_same_campus_schools(session: AsyncSession) -> None:
    # 한 캠퍼스의 초·중·고(이름·좌표 같음)는 서로 다른 학교다. 같은 종류·이름·좌표만 중복으로 본다
    items = [
        school("1", "초등학교"),
        school("2", "중학교"),
        school("3", "고등학교"),
        school("4", "고등학교"),
    ]
    result = await import_source(
        session,
        FakePages([JsonPage(items=items, total_count=4, page=1)]),
        FacilitySource.SCHOOL_STD,
    )
    assert result.saved == 3  # 4번은 3번과 종류·이름·좌표가 같아 중복
    ids = (await session.scalars(select(Facility.source_id).order_by(Facility.source_id))).all()
    assert ids == ["1", "2", "3"]


async def test_import_does_not_delete_when_fetch_is_incomplete(session: AsyncSession) -> None:
    await seed(session)  # source_id a, b, c, d
    partial = JsonPage(items=[school("a", "초등학교", "시설a")], total_count=100, page=1)
    result = await import_source(session, FakePages([partial]), FacilitySource.SCHOOL_STD)
    assert result.removed == 0  # 100건 중 1건만 받았으므로 나머지를 폐교로 보지 않는다
    assert await session.scalar(select(func.count()).select_from(Facility)) == 4

    full = JsonPage(items=[school("a", "초등학교", "시설a")], total_count=1, page=1)
    result = await import_source(session, FakePages([full]), FacilitySource.SCHOOL_STD)
    assert result.removed == 3  # 전체를 받았으면 없는 시설은 지운다


async def test_region_code_is_reset_when_location_changes(session: AsyncSession) -> None:
    await seed(session)
    await session.execute(
        text("UPDATE facilities SET region_code = 'OLD' WHERE source_id IN ('a', 'b')")
    )
    await repo.upsert(
        session,
        [
            rec("a", FacilityKind.SCHOOL, "초등학교", 127.40, 36.40),  # 옮김
            rec("b", FacilityKind.HOSPITAL, "종합병원", 127.36, 36.36),  # 그대로
        ],
    )
    await session.flush()
    rows = dict(
        (
            await session.execute(
                select(Facility.source_id, Facility.region_code).where(
                    Facility.source_id.in_(["a", "b"])
                )
            )
        ).all()
    )
    assert rows == {"a": None, "b": "OLD"}


async def test_truncation_mixes_kinds(
    session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 상한을 넘으면 종류를 번갈아 고른다: 마트가 통째로 잘리지 않게
    from app.services import facilities as service

    monkeypatch.setattr(service, "MAX_MARKERS", 4)
    records = [
        rec(f"s{i}", FacilityKind.SCHOOL, "초등학교", 127.35, 36.35 + i / 1000) for i in range(6)
    ]
    records += [
        rec(f"m{i}", FacilityKind.STORE, "대형마트", 127.36, 36.35 + i / 1000) for i in range(2)
    ]
    await repo.upsert(session, records)
    await session.flush()
    result = await service.get_markers(
        session,
        bbox=(127.33, 36.34, 127.37, 36.37),
        kinds=[FacilityKind.SCHOOL, FacilityKind.STORE],
    )
    assert result.truncated
    assert sorted(i.kind.value for i in result.items) == ["school", "school", "store", "store"]


class FakeKindergartens:
    """유치원알리미 가짜: 시·군·구마다 정해 둔 목록, 실패할 곳은 KindergartenError."""

    def __init__(
        self, by_code: dict[str, list[dict[str, str]]], failing: frozenset[str] = frozenset()
    ) -> None:
        self.by_code, self.failing = by_code, failing

    async def fetch(self, sigungu_code: str, *, retries: int = 2) -> list[dict[str, Any]]:
        if sigungu_code in self.failing:
            raise KindergartenError(f"유치원알리미 {sigungu_code} 요청 실패: ConnectError")
        return self.by_code.get(sigungu_code, [])


def _kg(code: str, name: str) -> dict[str, str]:
    return {
        "kindercode": code,
        "kindername": name,
        "establish": "공립(병설)",
        "addr": "대전",
        "lttdcdnt": "36.35",
        "lngtcdnt": "127.38",
    }


async def test_kindergarten_import_and_no_delete_when_a_district_fails(
    session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    """유치원 수집: 시·군·구마다 받아 저장. 한 곳이라도 실패하면 '이번에 없던 유치원 지우기'를 하지 않는다."""
    from app.repositories import regions as region_repo
    from app.services.facilities_import import import_kindergartens

    async def codes(_: AsyncSession) -> list[str]:
        return ["30200", "30230"]

    monkeypatch.setattr(region_repo, "list_trade_sigungu_codes", codes)
    first = await import_kindergartens(
        session,
        FakeKindergartens(
            {"30200": [_kg("a", "가유치원"), _kg("b", "나유치원")], "30230": [_kg("c", "다유치원")]}
        ),
    )
    assert (first.saved, first.removed) == (3, 0)
    # 두 번째: 30230을 못 받음 → c는 이번에 없지만 지우지 않는다
    second = await import_kindergartens(
        session, FakeKindergartens({"30200": [_kg("a", "가유치원")]}, failing=frozenset({"30230"}))
    )
    assert second.removed == 0
    # 세 번째: 모두 받았고 b·c가 없음 → 지운다
    third = await import_kindergartens(
        session, FakeKindergartens({"30200": [_kg("a", "가유치원")], "30230": []})
    )
    assert third.removed == 2


class FailingAfterFirstPage(FakePages):
    """첫 페이지를 준 뒤 연결이 끊기는 출처(운영에서 긴 수집이 중간에 실패한 경우)."""

    async def iter_json_pages(
        self,
        url: str,
        params: dict[str, str],
        what: str,
        *,
        rows: int = 100,
        request_timeout: float = 60,
        retries: int = 2,
    ) -> AsyncIterator[JsonPage]:
        yield self.pages[0]
        raise RuntimeError("연결 끊김")


async def test_import_keeps_pages_saved_before_a_failure(session: AsyncSession) -> None:
    """수집이 중간에 실패해도 그 전에 받은 묶음은 저장돼 남는다(다시 돌리면 이어서 덮어쓰기)."""
    first = JsonPage(
        items=[school("1", "초등학교", name="가학교"), school("2", "중학교", name="나학교")],
        total_count=4,
        page=1,
    )
    with pytest.raises(RuntimeError):
        await import_source(session, FailingAfterFirstPage([first]), FacilitySource.SCHOOL_STD)
    await session.rollback()  # 실패한 뒤의 정리: 커밋된 묶음만 남는다
    ids = (await session.scalars(select(Facility.source_id).order_by(Facility.source_id))).all()
    assert ids == ["1", "2"]


class ShufflingPages(FakePages):
    """페이지 순서가 고정되지 않는 출처: 첫 바퀴는 겹쳐서 일부가 빠지고, 두 번째 바퀴에 빠진 것이 나온다."""

    def __init__(self, passes: list[list[JsonPage]]) -> None:
        super().__init__([])
        self.passes = passes
        self.calls = 0

    async def iter_json_pages(
        self,
        url: str,
        params: dict[str, str],
        what: str,
        *,
        rows: int = 100,
        request_timeout: float = 60,
        retries: int = 2,
    ) -> AsyncIterator[JsonPage]:
        pages = self.passes[min(self.calls, len(self.passes) - 1)]
        self.calls += 1
        for p in pages:
            yield p


def pharmacy(pid: str) -> dict[str, str]:
    return {
        "ykiho": pid,
        "yadmNm": f"약국{pid}",
        "addr": "대전",
        "XPos": f"127.3{pid}",
        "YPos": "36.35",
    }


async def test_unstable_paging_source_goes_around_until_complete(session: AsyncSession) -> None:
    """약국처럼 페이지끼리 겹치는 출처: 서로 다른 항목이 전체 건수에 닿을 때까지 다시 돌아 빠짐없이 모은다."""
    first = [  # 전체 4곳인데 겹쳐서 1·2·2·3만 나옴
        JsonPage(items=[pharmacy("1"), pharmacy("2")], total_count=4, page=1),
        JsonPage(items=[pharmacy("2"), pharmacy("3")], total_count=4, page=2),
    ]
    second = [
        JsonPage(items=[pharmacy("4"), pharmacy("1")], total_count=4, page=1),
        JsonPage(items=[pharmacy("3"), pharmacy("2")], total_count=4, page=2),
    ]
    source = ShufflingPages([first, second])
    result = await import_source(session, source, FacilitySource.HIRA_PHARMACY)
    assert source.calls == 2  # 두 바퀴째에 다 모여서 멈춤
    assert (result.fetched, result.saved) == (4, 4)
    ids = (await session.scalars(select(Facility.source_id).order_by(Facility.source_id))).all()
    assert ids == ["1", "2", "3", "4"]


async def test_unstable_source_never_deletes_when_incomplete(session: AsyncSession) -> None:
    """다 못 모은 바퀴에서는 앞서 받아 둔 시설을 지우지 않는다(이번에 못 본 것일 뿐일 수 있다).

    39/40(97.5%)처럼 예전 기준(95%)은 넘어도, 순서가 고정되지 않는 출처는 100%일 때만 지운다.
    """
    ids = [f"{n:02d}" for n in range(40)]
    full = [JsonPage(items=[pharmacy(i) for i in ids], total_count=40, page=1)]
    await import_source(session, ShufflingPages([full]), FacilitySource.HIRA_PHARMACY)
    partial = [JsonPage(items=[pharmacy(i) for i in ids[:39]], total_count=40, page=1)]
    result = await import_source(session, ShufflingPages([partial]), FacilitySource.HIRA_PHARMACY)
    assert result.removed == 0
    assert await session.scalar(select(func.count()).select_from(Facility)) == 40
