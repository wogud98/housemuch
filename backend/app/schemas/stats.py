"""GET /stats 응답 형식 (지도 색칠용)."""

from typing import Literal

from pydantic import BaseModel, Field

from app.domain.housing import HousingType, RegionLevel


class RegionValue(BaseModel):
    code: str = Field(description="법정동 코드 10자리")
    value: int | None = Field(description="색칠에 쓰는 대표값(원). 데이터 부족이면 null")
    n: int = Field(description="기간 안의 유효 거래 수")
    period_months: int = Field(description="실제로 쓴 기간(3·6·12개월)")
    high_dispersion: bool = Field(description="가격 차이가 큰 지역(최고·최저를 함께 보여 줌)")


# 지도 대표값 종류. 화면은 거래가 중위값을 기본으로 보여 준다(사용자 피드백 2026-12-01: 평당가는 보기 불편)
Metric = Literal["median_per_m2", "median_price_krw"]


class MapStatsResponse(BaseModel):
    base_ym: str = Field(description="기준 월 YYYYMM")
    level: RegionLevel
    housing_type: HousingType
    metric: Metric = Field(
        description="대표값 종류. 요청한 값(없으면 단독·다가구는 거래가 중위값, 나머지는 ㎡당 중위가)"
    )
    breaks: list[int] = Field(description="색 단계 경계값(오름차순). 비어 있으면 한 가지 색")
    items: list[RegionValue]
    source: str = "국토교통부 실거래가 공개시스템(공공데이터포털)"


class AffordableValue(BaseModel):
    code: str = Field(description="법정동 코드 10자리(요청한 단계)")
    n: int = Field(description="최근 12개월 유효 거래 수")
    inside: int = Field(description="그중 최대 집값 이하로 거래된 수")
    share: float | None = Field(description="inside / n. 거래가 적으면(MIN_TRADES 미만) null")


class AffordableResponse(BaseModel):
    """GET /stats/affordable: "살 수 있는 곳" 히트맵. 지역마다 최근 거래 중 내 예산 안 거래 비율."""

    base_ym: str
    level: RegionLevel
    housing_type: HousingType
    period_months: int = 12
    min_trades: int = Field(description="비율을 보여 주는 최소 거래 수")
    items: list[AffordableValue]
    source: str = "국토교통부 실거래가 공개시스템(공공데이터포털)"
