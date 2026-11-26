"""받은 의견(사용자 요청 2026-11-26). 메일로 보내기 전에 먼저 저장해서, 메일이 실패해도 잃지 않는다.

개인정보: 글 내용, 남긴 연락처(선택), 회원이면 계정. 탈퇴하면 함께 지운다(CASCADE). 처리방침 참고.
"""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Feedback(Base):
    __tablename__ = "feedback"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    message: Mapped[str] = mapped_column(Text)
    contact: Mapped[str | None] = mapped_column(String(200))
    page: Mapped[str | None] = mapped_column(String(200))
    emailed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )  # 메일 보낸 시각(아직이면 NULL)
