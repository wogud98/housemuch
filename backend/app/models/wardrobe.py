"""재리 옷장(specs/002, 사용자 결정 2026-11-27). 탈퇴하면 사용자와 함께 지워진다(CASCADE).

- wardrobes: 사용자마다 한 줄. 쓴 모자, 연 상자 수(첫 상자 당첨 판정), 오늘 연 횟수(한국 날짜)·마지막으로 연 때(10분 대기),
  첫 로그인 보상(수박)을 받은 때
- wardrobe_items: 가진 모자(사용자·모자마다 한 줄, 얻은 때)
"""

from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, SmallInteger, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Wardrobe(Base):
    __tablename__ = "wardrobes"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    equipped: Mapped[str | None] = mapped_column(String(20))  # NULL = 모자 없음(basic)
    chests_opened: Mapped[int] = mapped_column(Integer, server_default="0")
    opens_day: Mapped[date | None] = mapped_column(Date)  # 한국 날짜
    opens_today: Mapped[int] = mapped_column(SmallInteger, server_default="0")
    last_open_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    welcome_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class WardrobeItem(Base):
    __tablename__ = "wardrobe_items"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    hat: Mapped[str] = mapped_column(String(20), primary_key=True)
    obtained_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
