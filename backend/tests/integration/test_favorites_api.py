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


async def test_new_and_record_high_badges(
    ctx: tuple[AsyncClient, AsyncSession, int, str, str],
) -> None:
    """NEW = 최근 하루 안에 올라온 거래, 신고가 = 최근 5주 안 거래끼리 비교해 같은 단지·면적의 앞 거래보다 비쌈."""
    from datetime import UTC, datetime

    client, session, apt_id, mine, _ = ctx
    client.cookies.set("hm_session", mine)
    await client.post("/me/favorites", json={"complex_id": apt_id}, headers=CSRF)
    await client.post("/me/favorites", json={"region_code": DONG}, headers=CSRF)

    def badges(items: list[dict]) -> dict[str, tuple[int, bool]]:  # type: ignore[type-arg]
        return {
            "complex" if i["complex_id"] else "region": (i["new_trades"], i["new_high"])
            for i in items
        }

    # 10일 전 6억 2천: 5주 안 앞 거래가 없다(40일 전은 5주 밖) → 신고가 아님. 올라온 때가 없어 NEW도 아님
    first = (await client.get("/me/favorites")).json()["items"]
    assert badges(first) == {"complex": (0, False), "region": (0, False)}

    now = datetime.now(UTC)
    for n, (days, price, seen, canceled) in enumerate(
        [
            (300, 900_000_000, None, False),  # 5주 밖의 더 비싼 거래는 비교하지 않는다
            (
                3,
                700_000_000,
                now,
                False,
            ),  # 오늘 올라온 신고가(5주 안 앞 거래 10일 전 6억 2천보다 비쌈)
            (2, 9_000_000_000, now, True),  # 해제된 거래는 NEW·신고가 모두 아님
        ]
    ):
        session.add(
            Trade(
                dedup_key=f"n{n}",
                housing_type=HousingType.APARTMENT,
                region_code=DONG,
                complex_id=apt_id,
                deal_date=date.today() - timedelta(days=days),
                price_krw=price,
                area_m2=Decimal("84.00"),
                floor=5,
                deal_kind=DealKind.BROKERED,
                canceled=canceled,
                first_seen_at=seen,
            )
        )
    await session.flush()
    after = (await client.get("/me/favorites")).json()["items"]
    assert badges(after) == {"complex": (1, True), "region": (1, True)}
    # 그 거래도 보여 준다(누르면 그 단지를 연다): 단지 이름·면적·층·가격, NEW·신고가 표시
    news = next(i for i in after if i["complex_id"])["news"]
    assert [
        (
            n["complex_id"],
            n["complex_name"],
            n["price_krw"],
            n["area_m2"],
            n["floor"],
            n["is_new"],
            n["is_high"],
        )
        for n in news
    ] == [(apt_id, "봉명아파트", 700_000_000, 84.0, 5, True, True)]
    assert next(i for i in after if i["region_code"])["news"] == news  # 지역(봉명동)도 같은 거래
