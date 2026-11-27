"""재리 옷장 API 형식(specs/002)."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.domain.wardrobe import ALL_HATS


class HatItem(BaseModel):
    key: str
    tier: Literal["stray", "house", "divine", "special"] = Field(
        description="길냥이급·집냥이급·묘신급, special = 첫 로그인 보상(수박)"
    )
    owned: bool
    obtained_at: datetime | None


class WardrobeOut(BaseModel):
    hats: list[HatItem]
    equipped: str | None = Field(description="쓴 모자. null = 모자 없음(기본 재리)")
    opens_left: int = Field(description="오늘(한국 날짜) 더 열 수 있는 상자 수")
    next_open_at: datetime | None = Field(description="10분 대기 중이면 다시 열 수 있는 때")
    odds: dict[str, float] = Field(
        description="지금 상자의 등급별 확률(stray·house·divine, 꽝 miss). 다 모았으면 비어 있음(상자 안 나옴)"
    )
    welcome_pending: bool = Field(description="첫 로그인 보상(수박 특수 상자)을 아직 안 받음")


class ChestOut(BaseModel):
    hat: str | None = Field(description="나온 모자. null = 꽝")
    tier: str | None
    wardrobe: WardrobeOut


class EquipIn(BaseModel):
    key: str | None = Field(description="쓸 모자(가진 것만). null = 벗기(기본 재리)")

    @field_validator("key")
    @classmethod
    def _known(cls, v: str | None) -> str | None:
        if v is not None and v not in ALL_HATS:
            raise ValueError("없는 모자입니다")
        return v
