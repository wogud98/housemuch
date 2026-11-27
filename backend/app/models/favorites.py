"""즐겨찾기(사용자 결정 2026-11-26, 마이페이지에서 목록 확인).

한 줄 = 사용자 한 명이 고른 단지 하나 또는 지역(시·도·시·군·구·읍·면·동) 하나. 둘 중 하나만 채운다(CHECK).
사용자·단지·지역이 지워지면 함께 지워진다(CASCADE). 같은 대상을 두 번 넣을 수 없다(UNIQUE, NULL은 서로 다름).
개인정보: 어떤 단지·지역에 관심 있는지와 마지막으로 본 때만 담는다. 탈퇴하면 사용자와 함께 바로 지워진다.
"""

from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Favorite(Base):
    __tablename__ = "favorites"
    __table_args__ = (
        UniqueConstraint("user_id", "complex_id", name="uq_favorites_user_complex"),
        UniqueConstraint("user_id", "region_code", name="uq_favorites_user_region"),
        CheckConstraint("(complex_id IS NULL) <> (region_code IS NULL)", name="one_target"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    complex_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("complexes.id", ondelete="CASCADE")
    )
    region_code: Mapped[str | None] = mapped_column(
        String(10), ForeignKey("regions.code", ondelete="CASCADE")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # 마지막으로 본 때(새 거래·신고가 표시, domain/trade_news): 그때 거래 표의 가장 큰 id와 시각
    seen_trade_id: Mapped[int | None] = mapped_column(BigInteger)
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
