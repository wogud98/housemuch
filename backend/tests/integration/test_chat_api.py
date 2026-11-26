"""POST /chat: 되묻기 → 계산, 하루 질문 수 제한, 저장되는 대화에 개인정보 없음(Redis·LLM은 가짜)."""

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai import llm_steps
from app.ai.chat_graph import Category, Classification, WriteRequest
from app.core.config import Settings, get_settings
from app.db.redis import redis_dep
from app.db.session import get_session
from app.domain.auth_tokens import new_session_token, token_hash
from app.domain.housing import RegionLevel
from app.main import create_app
from app.models import Region
from app.repositories import auth as auth_repo
from app.schemas.chat import ChatRequest
from app.services import auth as auth_svc
from app.services import chat as chat_svc


class FakeKV:
    def __init__(self) -> None:
        self.data: dict[str, Any] = {}

    async def get(self, key: str) -> Any:
        return self.data.get(key)

    async def set(self, key: str, value: str, ex: int | None = None) -> None:
        self.data[key] = value

    async def incr(self, key: str) -> int:
        self.data[key] = int(self.data.get(key, 0)) + 1
        return int(self.data[key])

    async def expire(self, key: str, seconds: int) -> None:
        return None

    async def decr(self, key: str) -> int:
        self.data[key] = int(self.data.get(key, 0)) - 1
        return int(self.data[key])

    async def delete(self, key: str) -> None:
        self.data.pop(key, None)

    async def getdel(self, key: str) -> Any:
        return self.data.pop(key, None)


LIMIT = Settings().chat_daily_limit  # 하루 질문 수(설정값을 따른다)


@pytest.fixture
def kv() -> FakeKV:
    return FakeKV()


@pytest.fixture
async def client(
    session: AsyncSession, kv: FakeKV, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[AsyncClient]:
    async def classify(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        if "주식" in q:
            return Classification(category=Category.OTHER)
        c = Classification(category=Category.LOAN)
        if "용산" in q:
            c.region_name = "용산구"
        if "1억 5천" in q:
            c.savings, c.annual_income = 150_000_000, 70_000_000
            c.first_home = False
        return c

    async def write(req: WriteRequest) -> str:
        assert req.receipt is not None
        return "최대 2억 5,000만원, 최대 대출 1억원입니다. 실제 대출 한도는 금융기관 심사로 정해집니다."

    monkeypatch.setattr(llm_steps, "classify", classify)
    monkeypatch.setattr(llm_steps, "write", write)
    monkeypatch.setattr("app.services.chat.embed_query", lambda q: [0.0] * 768)

    session.add(
        Region(code="1100000000", level=RegionLevel.SIDO, name="서울특별시", full_name="서울특별시")
    )
    await session.flush()
    session.add(
        Region(
            code="1117000000",
            level=RegionLevel.SIGUNGU,
            name="용산구",
            full_name="서울특별시 용산구",
            parent_code="1100000000",
        )
    )
    await session.flush()

    app = create_app(Settings())

    async def s_override() -> AsyncIterator[AsyncSession]:
        yield session

    async def kv_override() -> FakeKV:
        return kv

    app.dependency_overrides[get_session] = s_override
    app.dependency_overrides[redis_dep] = kv_override
    # 상담은 로그인·동의를 마친 사용자만: 계정과 세션을 만들어 쿠키를 붙인다
    user = await auth_repo.find_or_create_user(session, "google", "sub-1", "테스터")
    user_id = user.id  # 동의 처리가 커밋하면 객체 값이 만료되므로 먼저 받아 둔다
    await auth_svc.give_consent(session, user)
    token = new_session_token()
    await auth_repo.create_session(
        session, token_hash(token), user_id, datetime.now(UTC) + timedelta(days=1)
    )
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test", cookies={"hm_session": token}
    ) as c:
        yield c


async def test_ask_then_calculate_and_scrub(client: AsyncClient, kv: FakeKV) -> None:
    r1 = await client.post(
        "/chat", json={"question": "용산에 집 살 수 있을까요? 연락처 010-1234-5678"}
    )
    assert r1.status_code == 200 and r1.headers["cache-control"] == "no-store"
    b1 = r1.json()
    assert b1["kind"] == "ask" and b1["remaining"] == LIMIT - 1 and b1["daily_limit"] == LIMIT
    stored = kv.data[f"chat:conv:{b1['conversation_id']}"]
    assert "5678" not in stored and "[전화번호]" in stored  # 개인정보는 지운 뒤 저장
    assert json.loads(stored)["slots"]["region_name"] == "용산구"

    r2 = await client.post(
        "/chat",
        json={"conversation_id": b1["conversation_id"], "question": "모은 돈 1억 5천, 연봉 7천"},
    )
    b2 = r2.json()
    assert (
        b2["kind"] == "answer"
        and b2["calc"]["max_price"] == 250_000_000
        and b2["calc"]["region"].endswith("용산구")
    )
    assert "2억 5,000만원" in b2["answer"]
    # 계산 뒤에도 받은 값을 기억한다(다음 질문 "노원구는?" 등에 이어 쓰기)
    assert (
        json.loads(kv.data[f"chat:conv:{b1['conversation_id']}"])["slots"]["savings"] == 150_000_000
    )


async def test_daily_limit_and_scope(client: AsyncClient) -> None:
    for i in range(LIMIT):
        r = await client.post("/chat", json={"question": "주식 추천"})
        assert (
            r.status_code == 200
            and r.json()["kind"] == "refuse"
            and r.json()["remaining"] == LIMIT - 1 - i
        )
        assert r.json()["reset_at"]  # 다시 채워지는 때(3시간 구간)
    r = await client.post("/chat", json={"question": "주식 추천"})
    assert r.status_code == 429 and "부터 다시 물어볼 수 있어요" in r.json()["detail"]


async def test_validation(client: AsyncClient) -> None:
    assert (await client.post("/chat", json={"question": ""})).status_code == 422
    assert (
        await client.post("/chat", json={"question": "x", "conversation_id": "bad"})
    ).status_code == 422


async def test_llm_outage_returns_503_and_refunds_quota(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        raise RuntimeError("503 UNAVAILABLE")

    monkeypatch.setattr(llm_steps, "classify", broken)
    r = await client.post("/chat", json={"question": "주식 추천"})
    assert r.status_code == 503 and "차감되지 않았습니다" in r.json()["detail"]
    monkeypatch.undo()


async def test_requires_login_and_consent(client: AsyncClient, session: AsyncSession) -> None:
    client.cookies.set("hm_session", "nope")
    anon = await client.post("/chat", json={"question": "주식 추천"})
    assert anon.status_code == 401
    user = await auth_repo.find_or_create_user(session, "kakao", "k-1", "동의전")
    token = new_session_token()
    await auth_repo.create_session(
        session, token_hash(token), user.id, datetime.now(UTC) + timedelta(days=1)
    )
    client.cookies.set("hm_session", token)
    pending = await client.post("/chat", json={"question": "주식 추천"})
    assert pending.status_code == 403  # 첫 동의 전


async def test_stream_sends_stages_then_result(client: AsyncClient) -> None:
    r = await client.post("/chat/stream", json={"question": "용산, 모은 돈 1억 5천, 연봉 7천"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
    events = [
        (
            b.split("\n")[0].removeprefix("event: "),
            json.loads(b.split("\n")[1].removeprefix("data: ")),
        )
        for b in r.text.strip().split("\n\n")
    ]
    assert [e for e, _ in events] == ["stage", "stage", "stage", "stage", "result"]
    assert [d["stage"] for e, d in events if e == "stage"] == [
        "classify",
        "calc",
        "retrieve",
        "write",
    ]
    result = events[-1][1]
    assert result["calc"]["max_price"] == 250_000_000 and len(result["calcs"]) == 1


async def test_stream_reports_quota_and_requires_login(client: AsyncClient) -> None:
    for _ in range(LIMIT):
        await client.post("/chat", json={"question": "주식 추천"})
    r = await client.post("/chat/stream", json={"question": "주식 추천"})
    assert "event: error" in r.text and '"status": 429' in r.text
    client.cookies.set("hm_session", "nope")
    assert (await client.post("/chat/stream", json={"question": "주식 추천"})).status_code == 401


async def test_cancelled_question_is_not_counted(
    client: AsyncClient, kv: FakeKV, session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    """답을 기다리다 연결이 끊겨(패널·탭 닫기) 작업이 취소되면 질문 수를 되돌린다."""
    started = asyncio.Event()

    async def slow(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        started.set()
        await asyncio.sleep(30)
        raise AssertionError("취소돼야 한다")

    monkeypatch.setattr(llm_steps, "classify", slow)
    task = asyncio.create_task(chat_svc.ask(session, kv, "user:x", ChatRequest(question="구리")))
    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert sum(int(v) for k, v in kv.data.items() if k.startswith("chat:quota:user:x")) == 0


async def test_stream_sends_heartbeat_while_waiting(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """답이 늦어도 빈 신호(SSE 주석)를 보내 중간 장비(CloudFront)가 연결을 끊지 않게 한다."""
    from app.api.v1 import chat as chat_api

    monkeypatch.setattr(chat_api, "HEARTBEAT_S", 0.05)

    async def slow_write(req: WriteRequest) -> str:
        await asyncio.sleep(0.3)
        return "최대 2억 5,000만원입니다."

    monkeypatch.setattr(llm_steps, "write", slow_write)
    r = await client.post("/chat/stream", json={"question": "용산, 모은 돈 1억 5천, 연봉 7천"})
    assert ": ping\n\n" in r.text and "event: result" in r.text


async def test_smalltalk_is_answered_without_llm_or_quota(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def boom(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        raise AssertionError("인사에는 LLM을 부르지 않는다")

    monkeypatch.setattr(llm_steps, "classify", boom)
    r = await client.post("/chat", json={"question": "안녕"})
    body = r.json()
    assert r.status_code == 200 and body["kind"] == "answer" and "재리" in body["answer"]
    assert body["remaining"] == LIMIT  # 질문 수를 쓰지 않음


async def test_llm_detected_smalltalk_refunds_quota(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """규칙이 모르는 잡담("ㅇㅈ")을 LLM이 잡으면 정해진 안내로 답하고 질문 수를 되돌린다."""

    async def smalltalk(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        return Classification(category=Category.SMALLTALK)

    monkeypatch.setattr(llm_steps, "classify", smalltalk)
    r = await client.post("/chat", json={"question": "ㅇㅈ"})
    body = r.json()
    assert body["kind"] == "answer" and "재리" in body["answer"] and body["remaining"] == LIMIT


async def test_second_account_on_same_browser_shares_device_quota(
    client: AsyncClient, session: AsyncSession
) -> None:
    """한 사람이 Google·카카오 두 계정으로 한도를 두 배로 쓰지 못하게 같은 브라우저(기기 쿠키)는 합쳐서 센다."""
    for _ in range(LIMIT):
        assert (await client.post("/chat", json={"question": "주식 추천"})).status_code == 200
    assert client.cookies.get("hm_device")  # 첫 응답에서 기기 쿠키를 받음
    other = await auth_repo.find_or_create_user(session, "kakao", "k-2", "두번째")
    other_id = other.id
    await auth_svc.give_consent(session, other)
    token = new_session_token()
    await auth_repo.create_session(
        session, token_hash(token), other_id, datetime.now(UTC) + timedelta(days=1)
    )
    client.cookies.set("hm_session", token)  # 같은 브라우저에서 다른 계정으로 로그인
    r = await client.post("/chat", json={"question": "주식 추천"})
    assert r.status_code == 429


async def test_service_wide_daily_cap(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "chat_total_daily_limit", 2)
    for _ in range(2):
        assert (await client.post("/chat", json={"question": "주식 추천"})).status_code == 200
    r = await client.post("/chat", json={"question": "주식 추천"})
    assert r.status_code == 429 and "마감" in r.json()["detail"]


async def test_understood_missing_and_form_values(client: AsyncClient) -> None:
    """되물을 때 빠진 값 목록, 화면 입력 칸 값으로 계산, '이렇게 이해했어요' 값."""
    b1 = (await client.post("/chat", json={"question": "용산에 집 살 수 있을까"})).json()
    assert b1["missing"] == ["savings", "annual_income", "first_home"]
    assert b1["understood"] == [
        {"key": "region_name", "label": "지역", "display": "용산구", "value": "용산구"}
    ]

    b2 = (
        await client.post(
            "/chat",
            json={
                "conversation_id": b1["conversation_id"],
                "question": "입력한 값으로 계산",
                "values": {
                    "savings": 150_000_000,
                    "annual_income": 70_000_000,
                    "first_home": False,
                },
            },
        )
    ).json()
    assert b2["kind"] == "answer" and b2["calc"]["max_price"] == 250_000_000 and b2["missing"] == []
    assert {"key": "first_home", "label": "생애최초", "display": "아니요", "value": False} in b2[
        "understood"
    ]

    bad = await client.post("/chat", json={"question": "x", "values": {"savings": -1}})
    assert bad.status_code == 422


async def test_llm_smalltalk_refund_is_capped(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """LLM이 잡담으로 본 질문은 질문 수를 되돌리지만, 3시간 구간에 정해진 횟수까지만(공짜 LLM 호출 남용 방지)."""

    async def smalltalk(q: str, h: list[dict[str, str]], known: str = "") -> Classification:
        return Classification(category=Category.SMALLTALK)

    monkeypatch.setattr(llm_steps, "classify", smalltalk)
    monkeypatch.setattr(chat_svc, "SMALLTALK_REFUND_LIMIT", 2)
    seen = [
        (await client.post("/chat", json={"question": "개꿀"})).json()["remaining"]
        for _ in range(4)
    ]
    assert seen[:2] == [LIMIT, LIMIT]  # 2번은 되돌림
    assert seen[2:] == [LIMIT - 1, LIMIT - 2]  # 그 뒤로는 센다


async def test_rating_stores_scrubbed_turn_and_can_change(
    client: AsyncClient, session: AsyncSession, kv: FakeKV
) -> None:
    """👍/👎(상담 개선 5단계): 답마다 번호가 붙고, 평가는 서버의 개인정보 지운 글로 저장, 다시 누르면 바뀐다."""
    from sqlalchemy import func, select

    from app.models import ChatEvent, ChatRating

    b1 = (
        await client.post(
            "/chat", json={"question": "용산에 집 살 수 있을까요? 연락처 010-1234-5678"}
        )
    ).json()
    b2 = (
        await client.post(
            "/chat",
            json={
                "conversation_id": b1["conversation_id"],
                "question": "모은 돈 1억 5천, 연봉 7천",
            },
        )
    ).json()
    assert (b1["turn"], b2["turn"]) == (1, 2)
    csrf = {"X-Requested-With": "housemuch"}
    rate = {
        "conversation_id": b1["conversation_id"],
        "turn": 1,
        "rating": -1,
        "reason": "연락처 010-1234-5678로 답 주세요",
    }
    assert (await client.post("/chat/rating", json=rate)).status_code == 403  # CSRF 헤더 없음
    assert (await client.post("/chat/rating", json=rate, headers=csrf)).status_code == 204
    row = await session.scalar(select(ChatRating))
    assert row is not None and row.rating == -1 and row.category == "loan_calc"
    assert (
        "5678" not in row.question and "[전화번호]" in row.question
    )  # 화면 글이 아닌 서버의 지운 글
    assert row.reason is not None and "5678" not in row.reason
    # 다시 누르면 바뀐다(한 답에 한 줄), 👍에는 이유를 남기지 않는다
    await client.post("/chat/rating", json={**rate, "rating": 1}, headers=csrf)
    rows = (await session.scalars(select(ChatRating))).all()
    assert len(rows) == 1 and rows[0].rating == 1 and rows[0].reason is None
    # 없는 답(번호)·만료된 대화는 404
    gone = await client.post("/chat/rating", json={**rate, "turn": 99}, headers=csrf)
    assert gone.status_code == 404
    # 이용 기록: 답마다 한 줄(글·계정 없이 종류·분류·시간)
    assert await session.scalar(select(func.count()).select_from(ChatEvent)) == 2


async def test_failed_answer_is_logged_as_failed(
    client: AsyncClient, session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    from sqlalchemy import select

    from app.models import ChatEvent

    async def broken(*a: Any, **k: Any) -> Any:
        raise RuntimeError("제공자 오류")

    monkeypatch.setattr(llm_steps, "classify", broken)
    r = await client.post("/chat", json={"question": "용산에 집 살 수 있을까요?"})
    assert r.status_code == 503
    assert (await session.scalars(select(ChatEvent.kind))).all() == ["failed"]


async def test_old_chat_records_are_purged(session: AsyncSession) -> None:
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import func, select, update

    from app.models import ChatEvent

    session.add_all(
        [ChatEvent(kind="answer", ms=10, calc=False), ChatEvent(kind="answer", ms=20, calc=False)]
    )
    await session.flush()
    first = await session.scalar(select(ChatEvent.id).order_by(ChatEvent.id))
    await session.execute(
        update(ChatEvent)
        .where(ChatEvent.id == first)
        .values(created_at=datetime.now(UTC) - timedelta(days=200))
    )
    assert await chat_svc.purge_old(session, datetime.now(UTC)) == (0, 1)
    assert await session.scalar(select(func.count()).select_from(ChatEvent)) == 1
