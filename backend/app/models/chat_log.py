"""상담 품질 기록(상담 개선 5단계, 사용자 결정 2026-11-27).

- ChatRating: 답변 하나에 대한 👍/👎. 그 답의 질문·답변은 서버가 가진 "개인정보를 지운 글"로만 저장한다
  (화면이 보낸 글을 믿지 않음). 탈퇴하면 함께 지우고(CASCADE), 180일 뒤 지운다.
- ChatEvent: 답변마다 종류·분류·걸린 시간·성공 여부만(글·계정 없음). 180일 뒤 지운다.
"""

from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ChatRating(Base):
    __tablename__ = "chat_ratings"
    __table_args__ = (
        UniqueConstraint("user_id", "conversation_id", "turn", name="uq_chat_ratings_turn"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    conversation_id: Mapped[str] = mapped_column(String(64))
    turn: Mapped[int] = mapped_column(Integer)
    rating: Mapped[int] = mapped_column(SmallInteger)  # 1 = 👍, -1 = 👎
    category: Mapped[str | None] = mapped_column(String(20))
    kind: Mapped[str] = mapped_column(String(10))
    question: Mapped[str] = mapped_column(Text)  # 개인정보를 지운 글
    answer: Mapped[str] = mapped_column(Text)
    reason: Mapped[str | None] = mapped_column(String(300))  # 👎일 때 고른·적은 이유(선택)


class ChatEvent(Base):
    __tablename__ = "chat_events"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    category: Mapped[str | None] = mapped_column(String(20))
    kind: Mapped[str] = mapped_column(
        String(10)
    )  # answer·ask·refuse·error·failed(제공자 오류·시간 초과)
    ms: Mapped[int] = mapped_column(Integer)  # 걸린 시간
    calc: Mapped[bool] = mapped_column(Boolean, default=False)  # 대출 계산을 했나
