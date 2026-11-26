"""GET /regions/{code} 응답 형식 (동네 상세 패널)."""

from datetime import date
from enum import StrEnum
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
    prev_price_krw: int | None = Field(
        None,
        description="같은 단지·같은 면적·같은 층의 바로 앞 거래 가격(없으면 null, 화면의 오르내림 표시)",
    )
    prev_deal_date: date | None = Field(None, description="그 앞 거래의 계약일")
    complex_id: int | None = Field(
        None, description="단지 번호(지역 거래 목록에서 단지로 이동할 때)"
    )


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


class OutlineLodName(StrEnum):
    """선택 테두리 벌 이름(domain/outlines.py OUTLINE_LODS와 같다)."""

    Z0 = "z0"
    Z9 = "z9"
    ORIG = "orig"


class OutlineLodItem(BaseModel):
    name: str
    min_zoom: float = Field(description="이 확대 단계부터 이 테두리를 쓴다")
    geometry: dict[str, Any] | None = Field(
        description="GeoJSON 선(WGS84). 너무 작아 사라지면 null"
    )


class RegionOutlineResponse(BaseModel):
    """GET /regions/{code}/outline: 선택 테두리용 바깥 경계(확대 단계별, 섬·잔 굴곡 정리). domain/outlines.py."""

    code: str
    lods: list[OutlineLodItem]
