"""재리 옷장 API(/me/wardrobe, specs/002): 첫 로그인 보상, 상자(첫 상자 당첨·하루 3번·10분 대기·중복 없음), 모자 쓰기."""

from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import get_session
from app.domain.auth_tokens import new_session_token, token_hash
from app.domain.wardrobe import DRAW_HATS
from app.main import create_app
from app.repositories import auth as auth_repo
from app.services import auth as auth_svc
from app.services import wardrobe as svc

CSRF = {"X-Requested-With": "housemuch"}


@pytest.fixture
async def ctx(session: AsyncSession) -> AsyncIterator[tuple[AsyncClient, AsyncSession, int]]:
    user = await auth_repo.find_or_create_user(session, "google", "wd", "옷장테스터")
    user_id = user.id
    await auth_svc.give_consent(session, user)
    token = new_session_token()
    await auth_repo.create_session(
        session, token_hash(token), user_id, datetime.now(UTC) + timedelta(days=1)
    )
    app = create_app(Settings())

    async def override() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        c.cookies.set("hm_session", token)
        yield c, session, user_id


def _rand(values: list[float]) -> Iterator[float]:
    return iter(values)


async def test_login_csrf_and_first_view(ctx: tuple[AsyncClient, AsyncSession, int]) -> None:
    client, _, _ = ctx
    assert (await client.post("/me/wardrobe/chests")).status_code == 403  # CSRF 헤더 없음
    w = (await client.get("/me/wardrobe")).json()
    assert w["equipped"] is None and w["welcome_pending"] is True and w["opens_left"] == 3
    assert [h["key"] for h in w["hats"]][0] == "melon" and not any(h["owned"] for h in w["hats"])
    assert "miss" not in w["odds"]  # 첫 상자는 꽝 없음
    client.cookies.clear()
    assert (await client.get("/me/wardrobe")).status_code == 401


async def test_welcome_melon_once_then_wear_it(ctx: tuple[AsyncClient, AsyncSession, int]) -> None:
    client, _, _ = ctx
    got = (await client.post("/me/wardrobe/welcome", headers=CSRF)).json()
    assert got["hat"] == "melon" and got["wardrobe"]["welcome_pending"] is False
    assert (await client.post("/me/wardrobe/welcome", headers=CSRF)).status_code == 409
    assert (
        await client.put("/me/wardrobe/equipped", json={"key": "witch"}, headers=CSRF)
    ).status_code == 404  # 없는 모자는 못 씀
    assert (
        await client.put("/me/wardrobe/equipped", json={"key": "nope"}, headers=CSRF)
    ).status_code == 422
    worn = (await client.put("/me/wardrobe/equipped", json={"key": "melon"}, headers=CSRF)).json()
    assert worn["equipped"] == "melon"
    off = (await client.put("/me/wardrobe/equipped", json={"key": None}, headers=CSRF)).json()
    assert off["equipped"] is None


async def test_chests_first_wins_three_a_day_ten_minutes_apart(
    ctx: tuple[AsyncClient, AsyncSession, int],
) -> None:
    _, session, user_id = ctx
    t0 = datetime(2026, 11, 28, 1, 0, tzinfo=UTC)  # 한국 10시
    rand = _rand([0.99, 0.0, 0.95, 0.0, 0.1, 0.0, 0.0, 0.0])
    first = await svc.open_chest(session, user_id, t0, rand=lambda: next(rand))
    assert first.hat in DRAW_HATS  # 꽝이 나올 난수(0.99)여도 첫 상자는 당첨
    with pytest.raises(svc.ChestCooldownError):  # 10분 안에는 못 엶
        await svc.open_chest(session, user_id, t0 + timedelta(minutes=9), rand=lambda: next(rand))
    second = await svc.open_chest(
        session, user_id, t0 + timedelta(minutes=10), rand=lambda: next(rand)
    )
    assert second.hat is None and second.tier is None  # 0.95 → 꽝(20%)
    third = await svc.open_chest(
        session, user_id, t0 + timedelta(minutes=20), rand=lambda: next(rand)
    )
    assert third.hat is not None and third.hat != first.hat  # 중복 없음
    assert third.wardrobe.opens_left == 0
    with pytest.raises(svc.NoOpensLeftError):  # 하루 3번
        await svc.open_chest(session, user_id, t0 + timedelta(hours=1), rand=lambda: next(rand))
    # 한국 날짜가 바뀌면 다시 3번
    nxt = await svc.get_wardrobe(session, user_id, t0 + timedelta(days=1))
    assert nxt.opens_left == 3 and "miss" in nxt.odds
