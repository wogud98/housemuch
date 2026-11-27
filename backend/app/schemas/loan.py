"""대출 한도 계산 요청·응답 형식. 입력한 소득·자산은 저장하지 않는다(AGENTS.md)."""

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.domain.loan_calc import Area, Binding, Buyer
from app.domain.policy_loans import HomeStatus, HouseType, Status

Product = Literal["variable", "mixed_5y", "periodic_5y"]


class LoanBaseRequest(BaseModel):
    """계산 공통 입력(은행 주담대·정책대출)."""

    region_code: str = Field(
        pattern=r"^\d{10}$", description="살 집이 있는 지역의 법정동 코드 10자리"
    )
    savings: int = Field(ge=0, le=10**12, description="모은 돈(원)")
    annual_income: int = Field(ge=0, le=10**11, description="연소득(원, 부부 합산 가능)")
    other_monthly_payment: int = Field(
        0, ge=0, le=10**10, description="매달 갚는 다른 대출 원리금(원)"
    )
    rate: float | None = Field(
        None, ge=0, le=0.3, description="은행 대출 금리(연, 0.04 = 4%). 없으면 기본값"
    )
    product: Product | None = Field(None, description="은행 금리 유형. 없으면 기본값")
    years: Literal[30, 40] | None = Field(None, description="만기(년). 없으면 기본값")


class LoanEstimateRequest(LoanBaseRequest):
    """은행 주담대만(예전 화면·상담 도구 호환)."""

    buyer: Buyer = Buyer.NO_HOME
    no_home_household_head: bool = Field(
        False,
        description="집이 없는 세대주인가(처분조건부 1주택 아님). 서민·실수요자 단계(규제지역 LTV 60%) 요건. "
        "모르면 false(낮은 LTV로 계산)",
    )


class SituationIn(BaseModel):
    """대출 조건을 바꾸는 상황(specs/003). 저장하지 않는다. null = 모름(모르는 조건은 된다고 계산하지 않음)."""

    home: HomeStatus = Field(
        HomeStatus.NO_HOME,
        description="집 보유: 세대원 전원 무주택·처분조건부 1주택·1주택 유지·2주택 이상",
    )
    household_head: bool | None = Field(None, description="세대주인가")
    first_home: bool = Field(False, description="세대원 전원이 평생 집을 가진 적 없음(생애최초)")
    newlywed: bool = Field(False, description="혼인신고 7년 이내 또는 3개월 안 결혼 예정")
    newborn: bool = Field(False, description="2년 안 출산·입양(2023-01-01 이후 출생)")
    children: int = Field(0, ge=0, le=20, description="만 19세 미만 자녀 수")
    single_parent: bool = False
    disabled: bool = Field(False, description="장애인 가구(상이 국가유공자 포함)")
    multicultural: bool = False
    fraud_victim: bool = Field(False, description="전세사기피해자 결정을 받음")
    youth_dream: bool = Field(False, description="청년 주택드림 청약통장 당첨 요건 충족")
    dual_income: bool | None = Field(None, description="맞벌이")
    applicant_income: int | None = Field(
        None, ge=0, le=10**11, description="신청인 본인 연소득(원)"
    )
    spouse_income: int | None = Field(None, ge=0, le=10**11, description="배우자 연소득(원)")
    net_assets_ok: bool | None = Field(
        None, description="부부합산 순자산이 기준(2026년 5.11억원) 이하"
    )
    under30_single_head: bool | None = Field(None, description="만 30세 미만 단독세대주")
    house_type: HouseType | None = None
    area_m2: float | None = Field(None, gt=0, le=1000, description="전용면적(㎡)")


class LoanOptionsRequest(LoanBaseRequest):
    situation: SituationIn = Field(default_factory=SituationIn)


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


class PolicyOption(BaseModel):
    """정책대출 하나의 결과. status: ok(가능)·check(reasons를 확인하면 가능)·no(reasons 때문에 안 됨)."""

    key: str
    name: str
    family: Literal["didimdol", "bogeumjari"]
    status: Status
    reasons: list[str]
    max_price: int | None
    loan: int | None
    binding: str | None = Field(
        description="대출을 정한 한도: ltv·limit(상품 한도)·dti·price(상품 집값 상한)·none"
    )
    ltv_rate: float | None
    limit: int | None
    rate: float | None = Field(description="적용 금리(우대·가산 반영)")
    years: int | None
    monthly_payment: int | None
    notes: list[str]
    sources: list[SourceItem]


class LoanOptionsResponse(BaseModel):
    """POST /loan/options: 은행 주담대와 정책대출을 한꺼번에. best = 가능한(ok) 것 중 최대 집값이 가장 큰 것."""

    bank: LoanEstimateResponse | None = Field(
        description="1주택 유지·다주택이면 null(bank_note에 이유)"
    )
    bank_note: str | None
    policy: list[PolicyOption]
    best: str | None = Field(description='"bank" 또는 정책대출 key. 가능한 것이 없으면 null')
    as_of: str
    rules_version: str
