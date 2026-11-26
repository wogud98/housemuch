"""생활 시설 수집: 공공데이터 → facilities (T-010).

출처 하나를 처음부터 끝까지 다시 받고(upsert), 이번에 없던 시설은 지운다(폐교·폐업 반영).
그 뒤 좌표로 법정동 코드를 채운다. 시설은 자주 바뀌지 않아 월 1회 정도 돌리면 된다.
"""

import logging
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from typing import Any, Protocol

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.datago import DatagoClient, JsonPage
from app.clients.kindergarten import KindergartenError
from app.domain.facilities import (
    HOSPITAL_CATEGORIES,
    FacilityRecord,
    FacilitySource,
    parse_hospital,
    parse_kindergarten,
    parse_park,
    parse_pharmacy,
    parse_school,
    parse_store,
)
from app.repositories import facilities as repo
from app.repositories import regions as region_repo

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SourceSpec:
    url: str
    # 요청 조건 묶음. 여러 개면 묶음마다 끝까지 받는다(예: 병원 종별코드마다 따로 요청)
    param_sets: tuple[dict[str, str], ...]
    parse: Callable[[dict[str, Any]], FacilityRecord | None]
    timeout: float = 60


# 실제 호출로 확인한 주소·조건(2026-11-19). 전통시장은 키 승인이 반영되면 확인 후 추가한다.
SOURCES: dict[FacilitySource, SourceSpec] = {
    FacilitySource.SCHOOL_STD: SourceSpec(
        url="https://api.data.go.kr/openapi/tn_pubr_public_elesch_mskul_lc_api",
        param_sets=({"type": "json"},),
        parse=parse_school,
    ),
    FacilitySource.HIRA: SourceSpec(
        url="https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList",
        param_sets=tuple({"_type": "json", "clCd": code} for code in HOSPITAL_CATEGORIES),
        parse=parse_hospital,
        timeout=150,  # 100건에 최대 약 50초
    ),
    FacilitySource.HIRA_PHARMACY: SourceSpec(
        url="https://apis.data.go.kr/B551182/pharmacyInfoService/getParmacyBasisList",
        param_sets=({"_type": "json"},),
        parse=parse_pharmacy,
        timeout=150,  # 병원정보서비스와 같은 서버라 느릴 때가 있다
    ),
    FacilitySource.PARK_STD: SourceSpec(
        url="https://api.data.go.kr/openapi/tn_pubr_public_cty_park_info_api",
        param_sets=({"type": "json"},),
        parse=parse_park,
    ),
    FacilitySource.LARGE_STORE: SourceSpec(
        url="https://apis.data.go.kr/1741000/large_scale_retail_stores/info",
        param_sets=({"returnType": "json", "cond[SALS_STTS_CD::EQ]": "01"},),  # 영업 중만
        parse=parse_store,
    ),
}


MIN_COMPLETE_RATIO = 0.95


@dataclass(frozen=True)
class ImportResult:
    source: FacilitySource
    fetched: int  # 출처에서 받은 행
    saved: int  # 범위 안이라 저장한 시설
    without_location: int  # 좌표가 없어 주소로 좌표 찾기가 필요한 시설
    removed: int  # 이번에 없어서 지운 시설
    region_assigned: int


class PageSource(Protocol):
    """iter_json_pages만 쓰므로 테스트에서 가짜로 바꿀 수 있게 좁힌 형태."""

    def iter_json_pages(
        self,
        url: str,
        params: dict[str, str],
        what: str,
        *,
        rows: int = ...,
        request_timeout: float = ...,
        retries: int = ...,
    ) -> AsyncIterator[JsonPage]: ...


@dataclass(frozen=True)
class Batch:
    """출처에서 받은 한 묶음(페이지 하나·시·군·구 하나). 출처마다 받는 방식이 달라도 저장은 같게 하려고 나눴다."""

    items: list[dict[str, Any]]
    expected: int  # 출처가 밝힌 전체 건수에 더할 값(공공데이터포털: 첫 페이지의 totalCount, 유치원알리미: 받은 수)
    ok: bool = True  # 이 묶음을 못 받았으면 False(그러면 "이번에 없던 시설 지우기"를 하지 않는다)


async def datago_feed(
    client: PageSource | DatagoClient, source: FacilitySource
) -> AsyncIterator[Batch]:
    """공공데이터포털 출처: 조건 묶음마다 페이지를 끝까지."""
    spec = SOURCES[source]
    for params in spec.param_sets:
        async for page in client.iter_json_pages(
            spec.url, params, source.value, request_timeout=spec.timeout
        ):
            yield Batch(page.items, page.total_count if page.page == 1 else 0)
            if page.page % 20 == 0:
                logger.info("%s: %d/%d행", source.value, page.page * 100, page.total_count)


class KindergartenSource(Protocol):
    async def fetch(self, sigungu_code: str, *, retries: int = ...) -> list[dict[str, Any]]: ...


async def kindergarten_feed(
    client: KindergartenSource, sigungu_codes: list[str]
) -> AsyncIterator[Batch]:
    """유치원알리미: 시·군·구마다 한 번(페이지 없음). 한 곳이라도 못 받으면 그 묶음을 실패로 알린다."""
    for n, code in enumerate(sigungu_codes, 1):
        try:
            items = await client.fetch(code)
        except KindergartenError as e:
            logger.warning("%s", e)
            yield Batch([], 0, ok=False)
            continue
        yield Batch(items, len(items))
        if n % 50 == 0:
            logger.info("kindergarten: 시·군·구 %d/%d", n, len(sigungu_codes))


async def import_records(
    session: AsyncSession,
    source: FacilitySource,
    parse: Callable[[dict[str, Any]], FacilityRecord | None],
    feed: AsyncIterator[Batch],
) -> ImportResult:
    """출처 하나를 처음부터 끝까지 받아 저장(공통). 받는 방식(feed)만 출처마다 다르다."""
    fetched = saved = without_location = 0
    keep: set[str] = set()
    expected = 0
    all_ok = True
    # 같은 점포가 관리번호만 다르게 두 번 등록된 경우가 있다(같은 세부 종류·이름·좌표) → 하나만 남긴다.
    # 세부 종류를 넣는 이유: 한 캠퍼스의 초·중·고는 이름·좌표가 같아도 다른 학교다(제주 국제학교 사례).
    seen_places: set[tuple[str, str, float | None, float | None]] = set()
    async for batch in feed:
        all_ok = all_ok and batch.ok
        expected += batch.expected
        fetched += len(batch.items)
        unique: dict[str, FacilityRecord] = {}
        for r in map(parse, batch.items):
            if r is None or r.source_id in keep:
                continue
            place = (r.category, r.name, r.lng, r.lat)
            if r.lng is not None and place in seen_places:
                continue
            seen_places.add(place)
            unique[r.source_id] = r  # 한 문장 안 중복 id는 ON CONFLICT가 허용하지 않는다
        saved += await repo.upsert(session, list(unique.values()))
        without_location += sum(1 for r in unique.values() if r.lng is None)
        keep.update(unique)
    # 모든 묶음을 받았고 전체의 95% 이상을 받았을 때만 "이번에 없던 시설"을 지운다(덜 받았으면 일부 실패로 보고 지우지 않음)
    complete = all_ok and bool(keep) and fetched >= expected * MIN_COMPLETE_RATIO
    if not complete:
        logger.warning(
            "%s: %d/%d행만 받아(또는 일부 실패) 삭제를 건너뜀", source.value, fetched, expected
        )
    removed = await repo.delete_missing(session, source, keep) if complete else 0
    assigned = await repo.assign_region_codes(session)
    await session.commit()
    return ImportResult(source, fetched, saved, without_location, removed, assigned)


async def import_source(
    session: AsyncSession, client: PageSource | DatagoClient, source: FacilitySource
) -> ImportResult:
    """공공데이터포털 출처(학교·병원·마트) 수집."""
    return await import_records(session, source, SOURCES[source].parse, datago_feed(client, source))


async def import_kindergartens(session: AsyncSession, client: KindergartenSource) -> ImportResult:
    """유치원알리미 수집: 실거래 수집과 같은 시·군·구 목록(구가 있는 시는 구 코드)으로 전국을 돈다."""
    codes = await region_repo.list_trade_sigungu_codes(session)
    return await import_records(
        session, FacilitySource.KINDERGARTEN, parse_kindergarten, kindergarten_feed(client, codes)
    )
