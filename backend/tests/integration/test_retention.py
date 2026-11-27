"""보관 기간 정리(services/retention): 처리방침에 적은 기간이 지난 기록만 지운다."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.auth_tokens import new_session_token, token_hash
from app.models import ChatEvent, ChatRating, Feedback, Session
from app.repositories import auth as auth_repo
from app.services import retention


async def _count(session: AsyncSession, model: type) -> int:
    return int(await session.scalar(select(func.count()).select_from(model)) or 0)


async def test_purge_removes_only_expired_records(session: AsyncSession) -> None:
    now = datetime.now(UTC)
    user = await auth_repo.find_or_create_user(session, "google", "ret-1", "보관시험")
    uid = user.id
    # 세션: 하나는 만료(어제), 하나는 살아 있음(내일)
    await auth_repo.create_session(
        session, token_hash(new_session_token()), uid, now - timedelta(days=1)
    )
    await auth_repo.create_session(
        session, token_hash(new_session_token()), uid, now + timedelta(days=1)
    )
    # 의견: 400일 전·어제 / 상담 평가·이용 기록: 200일 전·어제
    session.add_all(
        [
            Feedback(message="오래된 의견입니다"),
            Feedback(message="최근 의견입니다"),
            ChatEvent(kind="answer", ms=10, calc=False),
            ChatEvent(kind="answer", ms=20, calc=False),
            ChatRating(
                user_id=uid,
                conversation_id="c-old",
                turn=1,
                rating=1,
                kind="answer",
                question="q",
                answer="a",
            ),
            ChatRating(
                user_id=uid,
                conversation_id="c-new",
                turn=1,
                rating=-1,
                kind="answer",
                question="q",
                answer="a",
            ),
        ]
    )
    await session.flush()
    await session.execute(
        update(Feedback)
        .where(Feedback.message == "오래된 의견입니다")
        .values(created_at=now - timedelta(days=400))
    )
    old_event = await session.scalar(select(ChatEvent.id).order_by(ChatEvent.id))
    await session.execute(
        update(ChatEvent)
        .where(ChatEvent.id == old_event)
        .values(created_at=now - timedelta(days=200))
    )
    await session.execute(
        update(ChatRating)
        .where(ChatRating.conversation_id == "c-old")
        .values(created_at=now - timedelta(days=200))
    )

    counts = await retention.purge_expired(session, now)

    # 상담 전 설문은 이 테스트에서 만들지 않아 0(30일 미접속 삭제는 test_consult_profile_api에서)
    assert counts == {
        "consult_profiles": 0,
        "sessions": 1,
        "feedback": 1,
        "chat_ratings": 1,
        "chat_events": 1,
    }
    assert await _count(session, Session) == 1
    assert await session.scalar(select(Feedback.message)) == "최근 의견입니다"
    assert await session.scalar(select(ChatRating.conversation_id)) == "c-new"
    assert await _count(session, ChatEvent) == 1


async def test_retention_periods_match_privacy_policy() -> None:
    """처리방침(docs/privacy-policy.md)에 적은 기간과 코드가 같다."""
    from pathlib import Path

    policy = (Path(__file__).parents[3] / "docs" / "privacy-policy.md").read_text(encoding="utf-8")
    assert retention.FEEDBACK_DAYS == 365 and "받은 뒤 1년" in policy
    assert retention.CHAT_LOG_DAYS == 180 and "180일" in policy
    assert (
        retention.CONSULT_PROFILE_INACTIVE_DAYS == 30 and "30일 동안 접속하지 않으면 삭제" in policy
    )
