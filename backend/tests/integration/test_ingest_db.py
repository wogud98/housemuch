"""수집 흐름 통합 테스트: 가짜 공공데이터포털(실제 응답 샘플을 돌려줌) → DB 저장 → 시세 재계산."""

from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.datago import DatagoClient
from app.domain.housing import HousingType
from app.models import Complex, PriceStat, RawTrade, Region, Trade
from app.services.ingest import ingest_month, sync_regions
from app.services.price_stats import recompute_price_stats

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "datago"
TRADE_FIXTURES = {
    ("RTMSDataSvcAptTrade", "30200"): "apt_trade_30200_202610.xml",
    ("RTMSDataSvcOffiTrade", "30200"): "offi_trade_30200_202610.xml",
    ("RTMSDataSvcSHTrade", "30200"): "sh_trade_30200_202610.xml",
    ("RTMSDataSvcSHTrade", "43730"): "sh_trade_43730_202610.xml",
}


def fake_datago(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path.endswith("getStanReginCdList"):
        # 실제 API는 전국을 페이지로 주지만, 테스트는 두 지역 샘플을 한 페이지에 합쳐 준다.
        import json

        rows = []
        for code in ("30200", "43730"):
            data = json.loads((FIXTURES / f"stan_regin_cd_{code}.json").read_text())
            rows += data["StanReginCd"][1]["row"]
        body = {
            "StanReginCd": [
                {"head": [{"totalCount": len(rows)}, {"RESULT": {"resultCode": "INFO-0"}}]},
                {"row": rows},
            ]
        }
        return httpx.Response(200, text=json.dumps(body, ensure_ascii=False))
    api = path.split("/")[2]
    name = TRADE_FIXTURES[(api, request.url.params["LAWD_CD"])]
    return httpx.Response(200, text=(FIXTURES / name).read_text())


@pytest.fixture
async def client() -> AsyncIterator[DatagoClient]:
    async with httpx.AsyncClient(transport=httpx.MockTransport(fake_datago)) as http:
        # rows를 크게 잡아 샘플(totalCount가 실제 값이라 크다)에서 한 페이지만 받게 한다.
        yield DatagoClient("test-key", http, rows=10_000)


async def count(session: AsyncSession, model: type) -> int:
    return int(await session.scalar(select(func.count()).select_from(model)) or 0)


async def test_sync_regions_saves_all_levels_with_parents(
    session: AsyncSession, client: DatagoClient
) -> None:
    saved = await sync_regions(session, client)

    assert saved == 54 + 135
    bongmyeong = await session.get(Region, "3020011100")
    assert bongmyeong is not None
    assert bongmyeong.full_name == "대전광역시 유성구 봉명동"
    assert bongmyeong.parent_code == "3020000000"


async def test_ingest_saves_raw_trades_complexes_and_is_idempotent(
    session: AsyncSession, client: DatagoClient
) -> None:
    await sync_regions(session, client)

    apt = await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610")
    sh = await ingest_month(session, client, HousingType.DETACHED, "43730", "202610")

    assert (apt.items, apt.saved, apt.unmapped) == (3, 3, 0)
    assert (sh.unmapped, sh.saved) == (0, sh.items)
    assert await count(session, RawTrade) == 2
    trades_before = await count(session, Trade)
    assert trades_before == 3 + sh.items
    assert await count(session, Complex) >= 1  # 아파트 단지가 만들어졌다

    # 같은 달을 다시 받아도 거래가 늘지 않는다(dedup_key upsert).
    await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610")
    assert await count(session, Trade) == trades_before

    detached = await session.scalar(select(Trade).where(Trade.housing_type == HousingType.DETACHED))
    assert detached is not None
    assert detached.area_m2 is None and detached.plot_area_m2 is not None
    assert detached.region_code.startswith("43730")


async def test_ingest_requires_regions(session: AsyncSession, client: DatagoClient) -> None:
    with pytest.raises(RuntimeError, match="sync_regions"):
        await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610")


async def test_end_to_end_recompute_after_ingest(
    session: AsyncSession, client: DatagoClient
) -> None:
    await sync_regions(session, client)
    await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610")
    await ingest_month(session, client, HousingType.OFFICETEL, "30200", "202610")

    written = await recompute_price_stats(session, "202610")

    assert written > 0
    sigungu = await session.scalar(
        select(PriceStat).where(
            PriceStat.region_code == "3020000000",
            PriceStat.housing_type == HousingType.APARTMENT,
        )
    )
    assert sigungu is not None
    assert sigungu.n == 3  # 샘플이 3건뿐이라 MIN_TRADES(5) 미만
    assert sigungu.median_price_krw is None  # → 데이터 부족으로 표시된다


async def test_month_is_replaced_so_later_cancellation_is_reflected(session: AsyncSession) -> None:
    """1차 수집: 정상 2건(구분 불가) → 2차 수집: 그중 1건이 해제 + 재신고 1건. 결과가 최신 응답과 같아야 한다."""
    base = (
        "<aptNm>테스트단지</aptNm><aptDong> </aptDong><buildYear>2000</buildYear>"
        "<dealAmount>50,000</dealAmount><dealYear>2026</dealYear><dealMonth>10</dealMonth><dealDay>5</dealDay>"
        "<dealingGbn>중개거래</dealingGbn><excluUseAr>84.9</excluUseAr><floor>3</floor><jibun>1</jibun>"
        "<sggCd>30200</sggCd><umdNm>봉명동</umdNm>"
    )
    active = f"<item>{base}<cdealType> </cdealType><cdealDay> </cdealDay></item>"
    canceled = f"<item>{base}<cdealType>O</cdealType><cdealDay>26.11.04</cdealDay></item>"
    responses = [[active, active], [active, canceled, active]]

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("getStanReginCdList"):
            return fake_datago(request)
        items = responses[0]
        return httpx.Response(
            200,
            text="<response><header><resultCode>000</resultCode></header><body><items>"
            + "".join(items)
            + f"</items><totalCount>{len(items)}</totalCount></body></response>",
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        client = DatagoClient("test-key", http, rows=10_000)
        await sync_regions(session, client)

        first = await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610")
        assert first.saved == 2  # 구분할 수 없는 두 거래가 하나로 합쳐지지 않는다

        responses.pop(0)
        second = await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610")

    assert second.saved == 3
    rows = (await session.scalars(select(Trade).where(Trade.region_code == "3020011100"))).all()
    assert len(rows) == 3  # 이전 2건이 남지 않고 최신 3건으로 교체됐다
    assert sum(r.canceled for r in rows) == 1


async def test_backfill_resumes_and_stops_on_quota(session: AsyncSession) -> None:
    from app.services.backfill import backfill

    calls: list[tuple[str, str]] = []
    quota_after = {"n": 3}  # 3번째 실거래 호출부터 한도 초과

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("getStanReginCdList"):
            return fake_datago(request)
        calls.append((request.url.params["LAWD_CD"], request.url.params["DEAL_YMD"]))
        if len(calls) >= quota_after["n"]:
            return httpx.Response(
                200,
                text="<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR</errMsg>"
                "<returnReasonCode>22</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>",
            )
        return httpx.Response(200, text=(FIXTURES / "sh_trade_30200_202610.xml").read_text())

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        client = DatagoClient("test-key", http, rows=10_000)
        await sync_regions(session, client)  # 대상 시군구: 30200, 43730
        months = ["202609", "202610"]

        first = await backfill(session, client, months=months, housing_types=[HousingType.DETACHED])
        assert first.stopped_by_quota is True
        assert first.done == 2  # 한도 전까지 받은 것은 저장됐다

        quota_after["n"] = 10_000  # 다음 날: 한도 풀림
        second = await backfill(
            session, client, months=months, housing_types=[HousingType.DETACHED]
        )

    assert second.stopped_by_quota is False
    assert second.skipped == 2  # 이미 받은 2건은 건너뛰었다
    assert second.done == 2  # 나머지 2건만 새로 받았다
    assert first.done + second.done == 2 * 2  # 시군구 2 × 월 2


async def test_refresh_refetches_recent_months_and_recomputes(session: AsyncSession) -> None:
    from datetime import date

    from app.services.refresh import refresh_recent

    calls: list[tuple[str, str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("getStanReginCdList"):
            return fake_datago(request)
        api = request.url.path.split("/")[2]
        calls.append((api, request.url.params["LAWD_CD"], request.url.params["DEAL_YMD"]))
        empty = "<response><header><resultCode>000</resultCode></header><body><items></items><totalCount>0</totalCount></body></response>"
        return httpx.Response(200, text=empty)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        client = DatagoClient("test-key", http, rows=10_000)
        await sync_regions(session, client)  # 대상 시군구 2곳

        first = await refresh_recent(session, client, today=date(2026, 11, 19))
        second = await refresh_recent(session, client, today=date(2026, 11, 20))

    assert first.months == ["202609", "202610", "202611"]
    # 시군구 2 × 유형 4 × 3개월 = 24회. 다음 날에도 이미 받은 달을 건너뛰지 않고 다시 받는다.
    assert first.ingest.done == 24 and second.ingest.done == 24
    assert len(calls) == 48
    assert {ym for _, _, ym in calls} == {"202609", "202610", "202611"}
    assert set(first.stats_rows) == {"202609", "202610", "202611"}


def test_cron_schedule_is_4am_kst_with_long_timeout() -> None:
    from datetime import timedelta

    from app.core.clock import KST
    from app.workers.main import WorkerSettings

    assert KST.utcoffset(None) == timedelta(hours=9)
    job = next(j for j in WorkerSettings.cron_jobs if j.name.endswith("daily_refresh"))
    assert job.hour == 4 and job.minute == 0
    assert job.timeout_s == 3600


async def test_first_seen_is_kept_when_the_month_is_replaced(session: AsyncSession) -> None:
    """즐겨찾기 NEW: 달을 통째로 교체해도 '처음 본 때'는 이어지고, 처음 보는 거래에만 매일 재수집 시각이 붙는다.
    과거 일괄 수집(seen_now 없음)은 남기지 않는다."""
    from datetime import UTC, datetime

    def item(price: str, day: int) -> str:
        return (
            "<item><aptNm>테스트단지</aptNm><aptDong> </aptDong><buildYear>2000</buildYear>"
            f"<dealAmount>{price}</dealAmount><dealYear>2026</dealYear><dealMonth>10</dealMonth>"
            f"<dealDay>{day}</dealDay><dealingGbn>중개거래</dealingGbn><excluUseAr>84.9</excluUseAr>"
            "<floor>3</floor><jibun>1</jibun><sggCd>30200</sggCd><umdNm>봉명동</umdNm>"
            "<cdealType> </cdealType><cdealDay> </cdealDay></item>"
        )

    old, new = item("50,000", 5), item("60,000", 6)
    responses = [[old], [old, new], [old, new]]

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("getStanReginCdList"):
            return fake_datago(request)
        items = responses[0]
        return httpx.Response(
            200,
            text="<response><header><resultCode>000</resultCode></header><body><items>"
            + "".join(items)
            + f"</items><totalCount>{len(items)}</totalCount></body></response>",
        )

    async def seen() -> dict[int, datetime | None]:
        session.expire_all()
        rows = (await session.scalars(select(Trade).where(Trade.region_code == "3020011100"))).all()
        return {r.price_krw: r.first_seen_at for r in rows}

    t1 = datetime(2026, 11, 27, 19, 0, tzinfo=UTC)
    t2 = datetime(2026, 11, 28, 19, 0, tzinfo=UTC)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        client = DatagoClient("test-key", http, rows=10_000)
        await sync_regions(session, client)
        await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610")  # 일괄 수집
        assert await seen() == {500_000_000: None}
        responses.pop(0)
        await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610", seen_now=t1)
        assert await seen() == {500_000_000: None, 600_000_000: t1}  # 처음 보는 거래만
        responses.pop(0)
        await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610", seen_now=t2)
    assert await seen() == {500_000_000: None, 600_000_000: t1}  # 다음 날 다시 받아도 그대로
