"""즐겨찾기 API 형식(/me/favorites)."""

from datetime import date, datetime

from pydantic import BaseModel, Field, model_validator

from app.domain.housing import HousingType, RegionLevel


class FavoriteTarget(BaseModel):
    """넣을 대상: 단지 번호 또는 지역 코드 중 하나만."""

    complex_id: int | None = Field(default=None, ge=1)
    region_code: str | None = Field(default=None, pattern=r"^\d{2}(\d{3}(\d{5})?)?$")

    @model_validator(mode="after")
    def _one_target(self) -> "FavoriteTarget":
        if (self.complex_id is None) == (self.region_code is None):
            raise ValueError("complex_id와 region_code 중 하나만 주세요")
        return self


class FavoriteItem(BaseModel):
    id: int
    complex_id: int | None
    region_code: str | None
    name: str
    place: str
    housing_type: HousingType | None
    level: RegionLevel | None
    last_deal_date: date | None
    last_price_krw: int | None
    created_at: datetime
    new_trades: int = 0  # 마지막으로 본 뒤 들어온 거래 수(domain/trade_news)
    new_highs: int = 0  # 그중 같은 단지·전용면적 신고가 수


class FavoritesResponse(BaseModel):
    items: list[FavoriteItem]
    limit: int  # 한 사람이 넣을 수 있는 최대 개수
