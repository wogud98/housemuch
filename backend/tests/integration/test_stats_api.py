"""GET /stats 통합 테스트: 실제 앱 + 테스트 DB."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.redis import redis_dep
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


class FakeKV:
    """살 수 있는 곳 재료 캐시용 가짜 Redis(실제 Redis에 테스트 값이 남지 않게)."""

    def __init__(self) -> None:
        self.data: dict[str, Any] = {}

    async def get(self, key: str) -> Any:
        return self.data.get(key)

    async def set(self, key: str, value: str, ex: int | None = None) -> None:
        self.data[key] = value


@pytest.fixture
def kv() -> FakeKV:
    return FakeKV()


@pytest.fixture
async def client(session: AsyncSession, kv: FakeKV) -> AsyncIterator[AsyncClient]:
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session  # 테스트 트랜잭션 세션을 그대로 쓴다(끝나면 되돌림)

    async def kv_override() -> FakeKV:
        return kv

    app.dependency_overrides[get_session] = override
    app.dependency_overrides[redis_dep] = kv_override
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


async def test_affordable_share_per_region_and_class(
    client: AsyncClient, session: AsyncSession, kv: FakeKV
) -> None:
    """살 수 있는 곳 히트맵: 최근 거래 중 구분별 최대 집값 이하 비율. 취소 거래는 빼고, 거래가 적으면 비율 없음."""
    from datetime import date

    from app.domain.trade_parsing import DealKind
    from app.models import Trade

    session.add(stat("1117010100", RegionLevel.DONG, HousingType.APARTMENT))  # 기준 월(202610) 표시
    await session.flush()
    n = 0

    def trade(code: str, eok: int, *, canceled: bool = False) -> Trade:
        nonlocal n
        n += 1
        return Trade(
            area_m2=59 if eok < 5 else 84,
            dedup_key=f"t{n}",
            housing_type=HousingType.APARTMENT,
            region_code=code,
            deal_date=date(2026, 10, 1),
            price_krw=eok * 100_000_000,
            deal_kind=DealKind.BROKERED,
            canceled=canceled,
        )

    # 서울 용산구(규제지역): A동 5건(3·5·7·9·11억) + 취소 1건, B동 2건(4억)
    session.add_all([trade("1117010100", e) for e in (3, 5, 7, 9, 11)])
    session.add(trade("1117010100", 1, canceled=True))
    session.add_all([trade("1117010200", 4), trade("1117010200", 4)])
    # 경기 남양주시(수도권 비규제): 4억 1건 → 수도권 최대 3억이면 예산 밖(규제지역 값 6억을 쓰지 않음)
    session.add(trade("4136025000", 4))
    await session.flush()

    limits = {"max_regulated": 600_000_000, "max_capital": 300_000_000, "max_local": 200_000_000}
    sgg = await client.get("/stats/affordable", params={**limits, "level": "sigungu"})
    assert sgg.status_code == 200
    by = {i["code"]: i for i in sgg.json()["items"]}
    assert by["1117000000"] == {"code": "1117000000", "n": 7, "inside": 4, "share": 0.5714}
    assert by["4136000000"]["inside"] == 0 and by["4136000000"]["share"] is None  # 1건뿐

    dong = await client.get("/stats/affordable", params={**limits, "level": "dong"})
    d = {i["code"]: i for i in dong.json()["items"]}
    assert d["1117010100"]["share"] == 0.4  # 5건 중 2건(취소 1억은 빠짐)
    assert d["1117010200"]["share"] is None  # 2건 < 최소 5건

    # 84㎡ 이상만: 용산구는 5·7·9·11억 4건 중 5억 1건만 6억 이하
    big = await client.get(
        "/stats/affordable", params={**limits, "level": "sigungu", "min_area_m2": 84}
    )
    assert {i["code"]: (i["n"], i["inside"]) for i in big.json()["items"]}["1117000000"] == (4, 1)

    assert (await client.get("/stats/affordable", params={"level": "sigungu"})).status_code == 422
    # 무거운 재료(동별 가격)는 유형·월·면적마다 한 번만 만들어 캐시: 예산을 바꿔도 같은 재료를 쓴다
    assert sorted(kv.data) == [
        "afford:prices:v1:apartment:202610:0",
        "afford:prices:v1:apartment:202610:84",
    ]
    cheaper = await client.get(
        "/stats/affordable", params={**limits, "max_regulated": 300_000_000, "level": "sigungu"}
    )
    assert {i["code"]: i["inside"] for i in cheaper.json()["items"]}["1117000000"] == 1  # 3억 1건

    # 면적 상한 대출(디딤돌 85㎡): 은행 3억 + 59㎡ 거래(3·4·4억)는 4억까지 → 3억·4억·4억 = 3건(84㎡ 5억 이상은 안 됨)
    capped = {
        "capped_area_m2": 85,
        "capped_max_regulated": 400_000_000,
        "capped_max_capital": 0,
        "capped_max_local": 0,
    }
    both = await client.get(
        "/stats/affordable",
        params={**limits, **capped, "max_regulated": 300_000_000, "level": "sigungu"},
    )
    assert {i["code"]: i["inside"] for i in both.json()["items"]}["1117000000"] == 3
    assert "afford:prices:v1:apartment:202610:0:max85" in kv.data
    # 넷 중 일부만 보내면 거절(조용히 무시하지 않음)
    half = await client.get(
        "/stats/affordable", params={**limits, "level": "sigungu", "capped_area_m2": 85}
    )
    assert half.status_code == 422
