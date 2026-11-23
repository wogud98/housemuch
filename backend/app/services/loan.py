"""대출 한도 계산: 규칙 파일(knowledge/loan/rules.json)을 읽어 domain/loan_calc에 넘긴다."""

import json
from datetime import datetime, timedelta, timezone
from functools import cache
from pathlib import Path
from typing import Any

from app.domain.loan_calc import LoanInput, RuleError, calculate
from app.schemas.loan import LoanEstimateRequest, LoanEstimateResponse, SourceItem

KST = timezone(timedelta(hours=9), name="KST")

__all__ = ["RuleError", "estimate", "load_rules"]


@cache
def load_rules() -> dict[str, Any]:
    """규칙 파일 위치: 컨테이너는 /app/knowledge, 로컬은 저장소 최상위 knowledge/."""
    here = Path(__file__).resolve()
    for root in (here.parents[2], here.parents[3]):
        path = root / "knowledge" / "loan" / "rules.json"
        if path.is_file():
            data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
            return data
    raise FileNotFoundError("knowledge/loan/rules.json을 찾지 못했습니다")


def estimate(req: LoanEstimateRequest) -> LoanEstimateResponse:
    rules = load_rules()
    defaults = rules["defaults"]
    rate = req.rate if req.rate is not None else float(defaults["rate"])
    product = req.product or defaults["product"]
    years = req.years or int(defaults["years"])
    on = datetime.now(KST).date()
    r = calculate(
        LoanInput(
            region_code=req.region_code,
            savings=req.savings,
            annual_income=req.annual_income,
            other_monthly_payment=req.other_monthly_payment,
            buyer=req.buyer,
            rate=rate,
            product=product,
            years=years,
        ),
        rules,
        on,
    )
    return LoanEstimateResponse(
        max_price=r.max_price,
        loan=r.loan,
        binding=r.binding,
        area=r.area,
        area_name=r.area_name,
        ltv_rate=r.ltv_rate,
        loan_cap=r.loan_cap,
        dsr_limit=r.dsr_limit,
        dsr_ratio=r.dsr_ratio,
        stress_rate=r.stress_rate,
        dsr_rate=r.dsr_rate,
        monthly_payment=r.monthly_payment,
        rate=rate,
        product=product,
        years=years,
        rate_note=None if req.rate is not None else defaults.get("rate_note"),
        rules_version=r.rules_version,
        as_of=on.isoformat(),
        notes=r.notes,
        sources=[SourceItem(title=s.title, url=s.url) for s in r.sources],
    )
