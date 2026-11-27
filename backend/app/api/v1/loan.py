"""대출 한도 계산 API. 로그인 없이 쓰고, 입력한 소득·자산은 저장하거나 로그로 남기지 않는다."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.schemas.loan import (
    LoanEstimateRequest,
    LoanEstimateResponse,
    LoanOptionsRequest,
    LoanOptionsResponse,
    RegulatedAreasResponse,
)
from app.services.loan import RuleError, estimate, options, regulated_areas

router = APIRouter(tags=["loan"])


@router.post("/loan/estimate", response_model=LoanEstimateResponse)
async def loan_estimate(req: LoanEstimateRequest, response: Response) -> LoanEstimateResponse:
    try:
        result = await estimate(req)
    except RuleError as e:
        # 규정 기간이 끝났거나 맞는 규정이 없음: 틀린 숫자를 보여 주느니 계산하지 않는다
        raise HTTPException(
            status_code=503, detail="대출 규정 확인이 필요해 지금은 계산할 수 없습니다"
        ) from e
    response.headers["Cache-Control"] = "no-store"  # 개인 입력이 담긴 결과는 캐시하지 않는다
    return result


@router.post("/loan/options", response_model=LoanOptionsResponse)
async def loan_options(req: LoanOptionsRequest, response: Response) -> LoanOptionsResponse:
    """은행 주담대와 상황에 맞는 정책대출(디딤돌 계열·보금자리론)을 함께. 상황은 저장하지 않는다."""
    try:
        result = await options(req)
    except RuleError as e:
        raise HTTPException(
            status_code=503, detail="대출 규정 확인이 필요해 지금은 계산할 수 없습니다"
        ) from e
    response.headers["Cache-Control"] = "no-store"
    return result


@router.get("/loan/regulated-areas", response_model=RegulatedAreasResponse)
async def loan_regulated_areas(
    response: Response, session: Annotated[AsyncSession, Depends(get_session)]
) -> RegulatedAreasResponse:
    """지도에 표기할 대출 규제지역(조정대상·투기과열 등). 계산기와 같은 규칙 파일을 쓴다."""
    result = await regulated_areas(session)
    response.headers["Cache-Control"] = "public, max-age=3600"
    return result
