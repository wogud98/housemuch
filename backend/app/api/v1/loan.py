"""대출 한도 계산 API. 로그인 없이 쓰고, 입력한 소득·자산은 저장하거나 로그로 남기지 않는다."""

from fastapi import APIRouter, HTTPException, Response

from app.schemas.loan import LoanEstimateRequest, LoanEstimateResponse
from app.services.loan import RuleError, estimate

router = APIRouter(tags=["loan"])


@router.post("/loan/estimate", response_model=LoanEstimateResponse)
def loan_estimate(req: LoanEstimateRequest, response: Response) -> LoanEstimateResponse:
    try:
        result = estimate(req)
    except RuleError as e:
        # 규정 기간이 끝났거나 맞는 규정이 없음: 틀린 숫자를 보여 주느니 계산하지 않는다
        raise HTTPException(
            status_code=503, detail="대출 규정 확인이 필요해 지금은 계산할 수 없습니다"
        ) from e
    response.headers["Cache-Control"] = "no-store"  # 개인 입력이 담긴 결과는 캐시하지 않는다
    return result
