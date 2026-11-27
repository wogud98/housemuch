"""즐겨찾기 API (/me/favorites): 로그인·동의한 사용자만, 자기 것만, 같은 대상은 하나, 개수 한도, 탈퇴 시 삭제."""

from collections.abc import AsyncIterator
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import get_session
from app.domain.auth_tokens import new_session_token, token_hash
from app.domain.housing import HousingType, RegionLevel
from app.domain.trade_parsing import DealKind
from app.main import create_app
from app.models import Complex, Favorite, Region, Trade
from app.repositories import auth as auth_repo
from app.services import auth as auth_svc
from app.services import favorites as fav_svc

DONG = "3020011800"
CSRF = {"X-Requested-With": "housemuch"}


async def _member(session: AsyncSession, sub: str) -> tuple[int, str]:
    user = await auth_repo.find_or_create_user(session, "google", sub, f"테스터{sub}")
    user_id = user.id
    await auth_svc.give_consent(session, user)
    token = new_session_token()
    await auth_repo.create_session(
        session, token_hash(token), user_id, datetime.now(UTC) + timedelta(days=1)
    )
    return user_id, token


@pytest.fixture
async def ctx(
    session: AsyncSession,
) -> AsyncIterator[tuple[AsyncClient, AsyncSession, int, str, str]]:
    for code, level, name, full, parent in [
        ("3000000000", RegionLevel.SIDO, "대전광역시", "대전광역시", None),
        ("3020000000", RegionLevel.SIGUNGU, "유성구", "대전광역시 유성구", "3000000000"),
        (DONG, RegionLevel.DONG, "봉명동", "대전광역시 유성구 봉명동", "3020000000"),
    ]:
        session.add(Region(code=code, level=level, name=name, full_name=full, parent_code=parent))
        await session.flush()
    apt = Complex(
        housing_type=HousingType.APARTMENT, region_code=DONG, name="봉명아파트", jibun="1"
    )
    session.add(apt)
    await session.flush()
    apt_id = apt.id
    for n, (days, price, canceled) in enumerate(
        [(40, 500_000_000, False), (10, 620_000_000, False), (5, 9_000_000_000, True)]
    ):
        session.add(
            Trade(
                dedup_key=f"f{n}",
                housing_type=HousingType.APARTMENT,
                region_code=DONG,
                complex_id=apt_id,
                deal_date=date.today() - timedelta(days=days),
                price_krw=price,
                area_m2=Decimal("84.00"),
                floor=3,
                deal_kind=DealKind.BROKERED,
                canceled=canceled,
            )
        )
    await session.flush()
    _, mine = await _member(session, "a")
    _, other = await _member(session, "b")

    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c, session, apt_id, mine, other


async def test_requires_login_and_csrf(
    ctx: tuple[AsyncClient, AsyncSession, int, str, str],
) -> None:
    client, _, apt_id, mine, _ = ctx
    assert (await client.get("/me/favorites")).status_code == 401
    client.cookies.set("hm_session", mine)
    assert (
        await client.post("/me/favorites", json={"complex_id": apt_id})
    ).status_code == 403  # CSRF 헤더 없음


async def test_add_list_remove(ctx: tuple[AsyncClient, AsyncSession, int, str, str]) -> None:
    client, _, apt_id, mine, _ = ctx
    client.cookies.set("hm_session", mine)
    r = await client.post("/me/favorites", json={"complex_id": apt_id}, headers=CSRF)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    item = r.json()["items"][0]
    # 단지는 가장 최근 거래(취소 제외)를 함께: 5일 전 취소 거래가 아니라 10일 전 6억 2천
    assert (item["name"], item["place"], item["last_price_krw"]) == (
        "봉명아파트",
        "대전광역시 유성구 봉명동",
        620_000_000,
    )
    # 같은 단지를 또 눌러도 하나
    again = await client.post("/me/favorites", json={"complex_id": apt_id}, headers=CSRF)
    assert len(again.json()["items"]) == 1
    # 지역도 넣으면 최근 것이 먼저
    both = (await client.post("/me/favorites", json={"region_code": DONG}, headers=CSRF)).json()[
        "items"
    ]
    assert [i["region_code"] for i in both] == [DONG, None] and both[0]["level"] == "dong"
    left = (await client.delete(f"/me/favorites/{both[0]['id']}", headers=CSRF)).json()["items"]
    assert [i["complex_id"] for i in left] == [apt_id]


async def test_cannot_touch_others(ctx: tuple[AsyncClient, AsyncSession, int, str, str]) -> None:
    client, _, apt_id, mine, other = ctx
    client.cookies.set("hm_session", mine)
    fav_id = (await client.post("/me/favorites", json={"complex_id": apt_id}, headers=CSRF)).json()[
        "items"
    ][0]["id"]
    client.cookies.set("hm_session", other)
    assert (await client.get("/me/favorites")).json()["items"] == []  # 남의 것은 안 보임
    await client.delete(f"/me/favorites/{fav_id}", headers=CSRF)  # 남의 것은 안 지워짐
    client.cookies.set("hm_session", mine)
    assert len((await client.get("/me/favorites")).json()["items"]) == 1


async def test_bad_targets_and_limit(
    ctx: tuple[AsyncClient, AsyncSession, int, str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, _, apt_id, mine, _ = ctx
    client.cookies.set("hm_session", mine)
    assert (
        await client.post("/me/favorites", json={"complex_id": 999_999_999}, headers=CSRF)
    ).status_code == 404
    assert (
        await client.post("/me/favorites", json={"region_code": "9999999999"}, headers=CSRF)
    ).status_code == 404
    both = {"complex_id": apt_id, "region_code": DONG}
    assert (await client.post("/me/favorites", json=both, headers=CSRF)).status_code == 422
    assert (await client.post("/me/favorites", json={}, headers=CSRF)).status_code == 422
    monkeypatch.setattr(fav_svc, "MAX_FAVORITES", 1)
    assert (
        await client.post("/me/favorites", json={"complex_id": apt_id}, headers=CSRF)
    ).status_code == 200
    full = await client.post("/me/favorites", json={"region_code": DONG}, headers=CSRF)
    assert full.status_code == 409


async def test_deleting_account_removes_favorites(
    ctx: tuple[AsyncClient, AsyncSession, int, str, str],
) -> None:
    client, session, apt_id, mine, _ = ctx
    client.cookies.set("hm_session", mine)
    await client.post("/me/favorites", json={"complex_id": apt_id}, headers=CSRF)
    assert (await client.delete("/auth/account", headers=CSRF)).status_code == 204
    assert await session.scalar(select(func.count()).select_from(Favorite)) == 0


def _trade(key: str, apt_id: int, days_ago: int, price: int, *, canceled: bool = False) -> Trade:
    return Trade(
        dedup_key=key,
        housing_type=HousingType.APARTMENT,
        region_code=DONG,
        complex_id=apt_id,
        deal_date=date.today() - timedelta(days=days_ago),
        price_krw=price,
        area_m2=Decimal("84.00"),
        floor=5,
        deal_kind=DealKind.BROKERED,
        canceled=canceled,
    )


async def test_new_trades_and_new_highs_until_seen(
    ctx: tuple[AsyncClient, AsyncSession, int, str, str],
) -> None:
    """넣은 뒤 들어온 거래만 새 거래, 그중 같은 단지·면적 이전 최고가(취소 제외 6.2억)를 넘으면 신고가.
    과거 거래를 늦게 채워 넣은 것(거래일이 신고 기한보다 오래됨)과 취소 거래는 세지 않는다. 보면 사라진다."""
    client, session, apt_id, mine, other = ctx
    client.cookies.set("hm_session", mine)
    for target in ({"complex_id": apt_id}, {"region_code": DONG}, {"region_code": "3000000000"}):
        r = await client.post("/me/favorites", json=target, headers=CSRF)
    assert all(i["new_trades"] == 0 and i["new_highs"] == 0 for i in r.json()["items"])

    session.add_all(
        [
            _trade("n1", apt_id, 2, 700_000_000),  # 신고가(이전 최고 6.2억, 취소된 90억은 제외)
            _trade("n2", apt_id, 1, 600_000_000),  # 새 거래지만 신고가 아님
            _trade("n3", apt_id, 400, 450_000_000),  # 과거 거래 채워 넣기: 새 거래로 세지 않음
            _trade("n4", apt_id, 1, 800_000_000, canceled=True),  # 취소: 세지 않음
        ]
    )
    await session.flush()
    items = (await client.get("/me/favorites")).json()["items"]
    assert {
        (i["complex_id"], i["region_code"]): (i["new_trades"], i["new_highs"]) for i in items
    } == {
        (apt_id, None): (2, 1),
        (None, DONG): (2, 1),
        (None, "3000000000"): (2, 1),  # 시·도 즐겨찾기도 아래 동의 거래를 센다
    }

    # 늦게 채워 넣은 과거 거래도 신고가의 비교 기준에는 들어간다: 그보다 싸면 신고가가 아니다
    session.add(_trade("n5", apt_id, 300, 750_000_000))
    session.add(
        _trade("n6", apt_id, 1, 720_000_000)
    )  # 7.5억(300일 전)보다 싸서 신고가 아님, 새 거래 +1
    await session.flush()
    items = (await client.get("/me/favorites")).json()["items"]
    assert next(i for i in items if i["complex_id"] == apt_id)["new_trades"] == 3
    assert (
        next(i for i in items if i["complex_id"] == apt_id)["new_highs"] == 0
    )  # 7억도 이제 7.5억보다 싸다

    complex_fav = next(i["id"] for i in items if i["complex_id"] == apt_id)
    # 남이 "봤음"으로 바꿀 수 없다
    client.cookies.set("hm_session", other)
    await client.post(f"/me/favorites/{complex_fav}/seen", headers=CSRF)
    client.cookies.set("hm_session", mine)
    assert (
        await client.post(f"/me/favorites/{complex_fav}/seen")
    ).status_code == 403  # CSRF 헤더 필요
    seen = (await client.post(f"/me/favorites/{complex_fav}/seen", headers=CSRF)).json()["items"]
    news = {(i["complex_id"], i["region_code"]): (i["new_trades"], i["new_highs"]) for i in seen}
    assert news[(apt_id, None)] == (0, 0)
    assert news[(None, DONG)] == (3, 0)  # 다른 즐겨찾기는 그대로(보지 않음)
