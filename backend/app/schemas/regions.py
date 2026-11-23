"""GET /regions/{code} 응답 형식 (동네 상세 패널)."""

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.domain.housing import HousingType, RegionLevel


class TrendPoint(BaseModel):
    base_ym: str = Field(description="기준 월 YYYYMM")
    value: int | None = Field(description="대표값(원). 데이터 부족이면 null")
    n: int
    period_months: int


class TradeRow(BaseModel):
    deal_date: date
    price_krw: int
    area_m2: float | None = Field(description="전용면적. 단독·다가구는 null")
    floor: int | None
    complex_name: str | None
    dong_name: str = Field(description="거래가 있었던 읍·면·동 이름")


class RegionDetailResponse(BaseModel):
    code: str
    name: str
    full_name: str
    level: RegionLevel
    housing_type: HousingType
    metric: Literal["median_per_m2", "median_price_krw"]
    trend: list[TrendPoint] = Field(description="기준 월별 대표값(오래된 달부터)")
    latest: TrendPoint | None = Field(description="기본 기준 월의 값")
    min_price_krw: int | None
    max_price_krw: int | None
    high_dispersion: bool
    recent_trades: list[TradeRow] = Field(description="최근 거래(해제 거래 제외, 최신순)")
    source: str = "국토교통부 실거래가 공개시스템(공공데이터포털)"


class RegionOutlineResponse(BaseModel):
    """GET /regions/{code}/outline: 선택 테두리가 경계를 따라 그려지는 애니메이션용 경계선."""

    code: str
    geometry: dict[str, Any] = Field(
        description="GeoJSON LineString 또는 MultiLineString(WGS84, 약 5m 단순화)"
    )
