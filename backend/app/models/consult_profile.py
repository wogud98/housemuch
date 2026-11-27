"""상담 전 설문 "내 상황"(specs/003 6-1, 사용자 결정 2026-11-27).

한 줄 = 저장에 동의한 사용자 한 명. 동의하지 않으면 줄이 없다(로그인 중에만 화면이 들고 있음).
- situation: 상황(집 보유·세대주·생애최초·신혼·출산·자녀 수 등, 민감하지 않은 것)
- sensitive_enc: 민감정보(장애·다문화)를 암호화한 값. 별도 동의했을 때만, 아니면 NULL(코드 검토 2026-11-27: 평문 저장하지 않음)
- amounts_enc: 자산·소득(모은 돈·소득·다른 대출)을 암호화한 값. 동의했을 때만, 아니면 NULL
- confirmed_at: 사용자가 마지막으로 확인한 때(90일 지나면 다시 확인)
- last_seen_at: 마지막 접속. 30일 동안 접속하지 않으면 줄을 지운다(services/retention)
개인정보: 탈퇴하면 사용자와 함께 바로 지워진다(CASCADE).
"""

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Integer, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ConsultProfile(Base):
    __tablename__ = "consult_profiles"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    situation: Mapped[dict[str, Any]] = mapped_column(JSONB)
    sensitive_enc: Mapped[str | None] = mapped_column(Text)
    amounts_enc: Mapped[str | None] = mapped_column(Text)
    confirmed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
