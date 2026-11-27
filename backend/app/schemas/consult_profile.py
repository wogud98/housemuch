"""상담 전 설문 "내 상황"(specs/003 6-1). 상황 항목 정의는 여기 한 곳: 계산 API(schemas/loan.SituationIn)가 이어받는다."""

from datetime import datetime

from pydantic import BaseModel, Field

from app.domain.policy_loans import HomeStatus


class ConsultSituation(BaseModel):
    """민감하지 않은 상황. null = 모름(모르는 조건은 계산에서 확인 필요)."""

    home: HomeStatus = Field(
        HomeStatus.NO_HOME,
        description="집 보유: 세대원 전원 무주택·처분조건부 1주택·1주택 유지·2주택 이상",
    )
    household_head: bool | None = Field(None, description="세대주인가")
    first_home: bool | None = Field(
        None, description="세대원 전원이 평생 집을 가진 적 없음(생애최초)"
    )
    newlywed: bool = Field(False, description="혼인신고 7년 이내 또는 3개월 안 결혼 예정")
    newborn: bool = Field(False, description="2년 안 출산·입양(2023-01-01 이후 출생)")
    children: int = Field(0, ge=0, le=20, description="만 19세 미만 자녀 수")
    single_parent: bool = False
    fraud_victim: bool = Field(False, description="전세사기피해자 결정을 받음")
    youth_dream: bool = Field(False, description="청년 주택드림 청약통장 당첨 요건 충족")
    dual_income: bool | None = Field(None, description="맞벌이")
    net_assets_ok: bool | None = Field(
        None, description="부부합산 순자산이 기준(2026년 5.11억원) 이하"
    )
    under30_single_head: bool | None = Field(None, description="만 30세 미만 단독세대주")


class ConsultSensitive(BaseModel):
    """민감정보(개인정보보호법): 저장은 별도 동의 때만."""

    disabled: bool = Field(False, description="장애인 가구(상이 국가유공자 포함)")
    multicultural: bool = False


class ConsultAmounts(BaseModel):
    """자산·소득(원). 저장은 동의 때만, 암호화."""

    savings: int | None = Field(None, ge=0, le=10**12, description="모은 돈")
    annual_income: int | None = Field(None, ge=0, le=10**11, description="연소득(부부 합산)")
    applicant_income: int | None = Field(None, ge=0, le=10**11, description="본인 연소득")
    spouse_income: int | None = Field(None, ge=0, le=10**11, description="배우자 연소득")
    other_monthly_payment: int | None = Field(
        None, ge=0, le=10**10, description="매달 갚는 다른 대출"
    )


class ConsultProfileIn(BaseModel):
    """PUT /me/consult-profile. save_situation이 false면 아무것도 저장하지 않는다(있던 것도 지움)."""

    situation: ConsultSituation
    sensitive: ConsultSensitive = Field(default_factory=ConsultSensitive)
    amounts: ConsultAmounts = Field(default_factory=ConsultAmounts)
    save_situation: bool = False
    save_amounts: bool = Field(
        False, description="자산·소득도 저장(암호화). save_situation이 true일 때만"
    )
    save_sensitive: bool = Field(
        False, description="민감정보도 저장(별도 동의). save_situation이 true일 때만"
    )


class ConsultProfileOut(BaseModel):
    saved: bool = Field(description="계정에 저장돼 있는가(아니면 아래 값은 비어 있음)")
    situation: ConsultSituation | None
    sensitive: ConsultSensitive | None = Field(description="별도 동의해 저장했을 때만")
    amounts: ConsultAmounts | None = Field(description="동의해 저장했을 때만(복호화한 값)")
    confirmed_at: datetime | None
    needs_recheck: bool = Field(description="확인한 지 recheck_days가 지나 다시 확인할 때")
    amounts_saving_available: bool = Field(
        description="서버에 암호화 키가 있어 자산·소득을 저장할 수 있는가"
    )
    recheck_days: int
    inactive_delete_days: int
