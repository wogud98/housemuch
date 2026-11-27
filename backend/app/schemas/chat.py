"""상담 챗봇 도구 입력·대화 형식(T-007). 도구 입력 설명은 LLM이 읽는 도구 설명서이기도 하다."""

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.consult_profile import ConsultAmounts
from app.schemas.loan import LoanOptionsResponse, SituationIn


class LoanCalcArgs(BaseModel):
    """대출 한도로 살 수 있는 최대 집값 계산(loan_calc). LLM은 값만 채우고 계산식은 바꿀 수 없다."""

    region_name: str = Field(
        description="살 집이 있는 지역 이름(예: 서울, 대전 유성구, 봉명동)", max_length=50
    )
    savings: int = Field(ge=0, le=10**12, description="모은 돈(원)")
    annual_income: int = Field(ge=0, le=10**11, description="연소득(원, 부부 합산 가능)")
    other_monthly_payment: int = Field(
        0, ge=0, le=10**10, description="매달 갚는 다른 대출 원리금(원). 모르면 0"
    )
    first_home: bool = Field(False, description="생애최초 주택 구입이면 true")
    no_home_household_head: bool = Field(
        False, description="집 없는 세대주(서민·실수요자 단계 요건). 상담 전 설문에서만 채운다"
    )
    rate: float | None = Field(
        None,
        ge=0,
        le=0.3,
        description="대출 금리(연, 0.045 = 4.5%). 말하지 않았으면 비움(기본 금리)",
    )
    product: Literal["variable", "mixed_5y", "periodic_5y"] | None = Field(
        None, description="금리 유형. 모르면 비움"
    )
    years: Literal[30, 40] | None = Field(None, description="만기(년). 모르면 비움")
    situation: SituationIn | None = Field(
        None,
        description="상담 전 입력창의 내 상황(정책대출 비교). 입력창에서만 채운다(대화 상태에는 남기지 않음)",
    )


class ChatRequest(BaseModel):
    """POST /chat. 소득·자산은 저장하지 않는다(대화 상태는 개인정보를 지운 글로 Redis에 1시간만)."""

    conversation_id: str | None = Field(
        None, pattern=r"^[0-9a-f]{32}$", description="이어지는 대화면 앞 응답의 값"
    )
    question: str = Field(min_length=1, max_length=500)
    values: "LoanValues | None" = Field(
        None,
        description="화면 입력 칸·고치기로 보낸 대출 계산 값. 있으면 질문 글을 AI로 읽지 않고 이 값으로 계산한다",
    )
    profile: "ChatProfile | None" = Field(
        None,
        description="상담 전 설문(입력창) 값. 질문 글에서 읽은 값과 다르면 이 값이 최종(사용자 결정 2026-11-27)",
    )


class ChatProfile(BaseModel):
    """상담 전 설문(입력창). 저장 여부와 상관없이 이 질문에만 쓴다(대화 상태와 함께 1시간)."""

    situation: "SituationIn"
    amounts: "ConsultAmounts"


class LoanValues(BaseModel):
    """화면에서 직접 고친 값(빈 칸은 그대로 둔다). 범위는 LoanCalcArgs와 같다."""

    region_name: str | None = Field(None, min_length=1, max_length=50)
    savings: int | None = Field(None, ge=0, le=10**12)
    annual_income: int | None = Field(None, ge=0, le=10**11)
    other_monthly_payment: int | None = Field(None, ge=0, le=10**10)
    first_home: bool | None = None


class UnderstoodValue(BaseModel):
    """'이렇게 이해했어요' 한 칸."""

    key: str
    label: str
    display: str
    value: str | int | float | bool = Field(description="고치기 칸의 처음 값(금액은 원)")


class ChatSource(BaseModel):
    title: str
    doc_path: str


class ChatResponse(BaseModel):
    conversation_id: str
    turn: int = Field(
        0, description="이 대화에서 몇 번째 답인지(👍/👎를 보낼 때 씀). 0 = 평가할 수 없는 답"
    )
    kind: Literal["answer", "ask", "refuse", "error"]
    answer: str
    calc: dict[str, object] | None = Field(
        None, description="대출 계산 결과(확인을 통과한 영수증의 결과). 여러 지역이면 첫 지역"
    )
    calcs: list[dict[str, object]] = Field(
        default_factory=list, description="지역마다의 계산 결과(여러 지역을 말했을 때 최대 3곳)"
    )
    loan_options: list[LoanOptionsResponse | None] = Field(
        default_factory=list,
        description="calcs와 같은 순서로 지역마다의 은행 + 정책대출 비교(입력창을 보냈을 때만, 아니면 null)",
    )
    sources: list[ChatSource] = Field(default_factory=list)
    understood: list[UnderstoodValue] = Field(
        default_factory=list,
        description="지금까지 받은 대출 계산 값(화면의 '이렇게 이해했어요'·고치기)",
    )
    missing: list[str] = Field(
        default_factory=list,
        description="되물을 때 빠진 값의 key(화면 입력 칸). region_name·savings·annual_income·first_home",
    )
    notices: list[str] = Field(default_factory=list)
    remaining: int = Field(description="오늘 남은 질문 수")
    reset_at: str | None = Field(
        None, description="1인 질문 수가 다시 채워지는 때(ISO, 한국 시간, 3시간 구간)"
    )
    daily_limit: int = Field(
        description="하루 질문 수(설정 chat_daily_limit, 화면의 'N / 한도' 표시용)"
    )


ChatRequest.model_rebuild()


class ChatRatingRequest(BaseModel):
    """답변 하나에 👍(1)/👎(-1). 이유는 👎일 때 선택."""

    conversation_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    turn: int = Field(ge=1)
    rating: Literal[1, -1]
    reason: str | None = Field(default=None, max_length=300)
