"""대출 한도 계산 요청·응답 형식. 입력한 소득·자산은 저장하지 않는다(AGENTS.md)."""

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.domain.loan_calc import Area, Binding, Buyer

Product = Literal["variable", "mixed_5y", "periodic_5y"]


class LoanEstimateRequest(BaseModel):
    region_code: str = Field(
        pattern=r"^\d{10}$", description="살 집이 있는 지역의 법정동 코드 10자리"
    )
    savings: int = Field(ge=0, le=10**12, description="모은 돈(원)")
    annual_income: int = Field(ge=0, le=10**11, description="연소득(원, 부부 합산 가능)")
    other_monthly_payment: int = Field(
        0, ge=0, le=10**10, description="매달 갚는 다른 대출 원리금(원)"
    )
    buyer: Buyer = Buyer.NO_HOME
    no_home_household_head: bool = Field(
        False,
        description="집이 없는 세대주인가(처분조건부 1주택 아님). 서민·실수요자 단계(규제지역 LTV 60%) 요건. "
        "모르면 false(낮은 LTV로 계산)",
    )
    rate: float | None = Field(
        None, ge=0, le=0.3, description="대출 금리(연, 0.04 = 4%). 없으면 기본값"
    )
    product: Product | None = Field(None, description="금리 유형. 없으면 기본값")
    years: Literal[30, 40] | None = Field(None, description="만기(년). 없으면 기본값")


class SourceItem(BaseModel):
    title: str
    url: str


class LoanEstimateResponse(BaseModel):
    max_price: int = Field(description="살 수 있는 최대 집값(원)")
    loan: int = Field(description="최대 대출 금액(원): 최대 집값을 살 때 빌리는 금액")
    binding: Binding = Field(description="대출 가능액을 정한 한도: ltv·cap(총액 한도)·dsr·none")
    area: Area
    area_name: str | None = Field(description="규제지역이면 지정 이름")
    ltv_rate: float
    loan_cap: int | None
    dsr_limit: int = Field(description="DSR로 빌릴 수 있는 최대 원금(원)")
    dsr_ratio: float
    stress_rate: float = Field(description="더한 스트레스 금리(적용비율 반영)")
    dsr_rate: float = Field(description="DSR 계산 금리 = 금리 + 스트레스 금리")
    monthly_payment: int = Field(description="필요한 대출을 실제 금리로 갚을 때 월 상환액(원)")
    rate: float
    product: Product
    years: int
    rate_note: str | None = Field(description="기본 금리의 근거(임시값 등)")
    rules_version: str
    as_of: str = Field(description="규정 기준일(계산한 날, 한국 시간)")
    notes: list[str]
    sources: list[SourceItem]


class RegulatedArea(BaseModel):
    prefix: str = Field(description="법정동 코드 앞자리(2자리 = 시도 전역, 5자리 = 시군구)")
    name: str
    since: str = Field(description="지정일(YYYY-MM-DD)")
    designations: list[str] = Field(
        description="예: 조정대상지역, 투기과열지구, 토지거래허가구역(~2026-12-31)"
    )
    source: SourceItem


class RegulatedAreasResponse(BaseModel):
    """GET /loan/regulated-areas: 오늘 기준 대출 규제지역 목록과 합친 바깥 경계."""

    as_of: str
    rules_version: str
    items: list[RegulatedArea]
    ltv_note: str = Field(description="규제지역 대출 규제 요약(무주택 기준)")
    outline: dict[str, Any] | None = Field(
        description="모든 규제지역을 합친 바깥 경계(GeoJSON 선, WGS84)"
    )
