"""보관 기간 정리: 처리방침(docs/privacy-policy.md)에 약속한 삭제를 한 곳에서(2026-11-27 정리).

예전엔 의견·상담 기록이 서비스마다 따로 RETENTION_DAYS와 삭제 함수를 두었고, 만료된 로그인 세션은 지우는 곳이 없었다.
보관 기간을 바꾸면 이 표와 처리방침을 함께 고친다. 매일 새벽 정기 작업(workers/main.purge_old_records)이 부른다.
"""

from datetime import datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories import auth as auth_repo
from app.repositories import chat_log as chat_log_repo
from app.repositories import consult_profile as consult_profile_repo
from app.repositories import feedback as feedback_repo

FEEDBACK_DAYS = 365  # 의견: 받은 뒤 1년(탈퇴한 회원의 의견은 바로, CASCADE)
CHAT_LOG_DAYS = 180  # 상담 답 평가(👍/👎)·이용 기록: 180일
CONSULT_PROFILE_INACTIVE_DAYS = (
    30  # 상담 전 설문(내 상황): 30일 동안 접속하지 않으면(사용자 결정 2026-11-27)
)
# 로그인 세션은 만료 시각(로그인 30일)이 지나면 바로


async def purge_expired(session: AsyncSession, now: datetime) -> dict[str, int]:
    """보관 기간이 지난 기록을 모두 지우고 종류별 지운 수를 돌려준다."""
    sessions = await auth_repo.delete_expired_sessions(session, now)
    feedback = await feedback_repo.delete_older_than(session, now - timedelta(days=FEEDBACK_DAYS))
    ratings, events = await chat_log_repo.delete_older_than(
        session, now - timedelta(days=CHAT_LOG_DAYS)
    )
    profiles = await consult_profile_repo.delete_inactive(
        session, now - timedelta(days=CONSULT_PROFILE_INACTIVE_DAYS)
    )
    await session.commit()
    return {
        "consult_profiles": profiles,
        "sessions": sessions,
        "feedback": feedback,
        "chat_ratings": ratings,
        "chat_events": events,
    }
