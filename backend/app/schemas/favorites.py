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


class FavoriteNewsTrade(BaseModel):
    """즐겨찾기에 뜬 NEW·신고가 거래 한 건(누르면 그 단지를 연다)."""

    complex_id: int | None
    complex_name: str | None
    housing_type: HousingType
    region_code: str
    deal_date: date
    price_krw: int
    area_m2: float | None
    floor: int | None
    is_new: bool
    is_high: bool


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
    new_trades: int = Field(0, description="최근 하루 안에 우리 사이트에 올라온 거래 수(NEW)")
    news: list[FavoriteNewsTrade] = Field(
        default_factory=list,
        description="NEW·신고가 거래(신고가 먼저, 그다음 최근에 올라온 순, 최대 5건)",
    )
    new_high: bool = Field(
        False,
        description="거래일이 최근 5주 안인 신고가 거래가 있음(같은 단지·같은 전용면적의 그 전 최고가 초과)",
    )


class FavoritesResponse(BaseModel):
    items: list[FavoriteItem]
    limit: int  # 한 사람이 넣을 수 있는 최대 개수
