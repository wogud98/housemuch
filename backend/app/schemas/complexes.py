"""단지 마커·단지 상세 응답 형식."""

from datetime import date

from pydantic import BaseModel, Field

from app.domain.housing import HousingType
from app.schemas.regions import TradeRow


class ComplexMarker(BaseModel):
    id: int
    name: str
    lng: float
    lat: float
    n: int = Field(description="최근 12개월 유효 거래 수(해제 제외)")
    median_per_m2: int | None = Field(description="최근 12개월 ㎡당 중위가(원). 단독·다가구는 null")
    median_price_krw: int | None = Field(description="최근 12개월 거래가 중위값(원)")
    last_deal_date: date | None


class ComplexMarkersResponse(BaseModel):
    housing_type: HousingType
    items: list[ComplexMarker]
    truncated: bool = Field(description="범위 안 단지가 너무 많아 거래가 많은 순으로 잘랐는지")


class ComplexDetailResponse(BaseModel):
    id: int
    name: str
    housing_type: HousingType
    address: str = Field(description="법정동 주소 + 지번")
    region_code: str = Field(description="단지가 있는 읍·면·동 코드")
    build_year: int | None
    lng: float | None
    lat: float | None
    n: int = Field(description="최근 12개월 유효 거래 수(마커와 같은 기준)")
    median_per_m2: int | None = Field(description="최근 12개월 ㎡당 중위가(마커와 같은 기준)")
    trades: list[TradeRow] = Field(description="거래 내역(해제 제외, 최신순, 최대 30건)")
    source: str = "국토교통부 실거래가 공개시스템(공공데이터포털)"
