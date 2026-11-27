"""대출 한도 계산: 규칙 파일(knowledge/loan/rules.json)을 읽어 domain/loan_calc에 넘긴다."""

import json
import logging
import time
from datetime import date, datetime, timedelta
from functools import cache
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.ecos import MORTGAGE_RATE, EcosError, latest_monthly
from app.core.clock import KST
from app.core.config import get_settings
from app.domain.loan_calc import Buyer, LoanInput, RuleError, calculate
from app.domain.policy_loans import HomeStatus, Situation, Status, evaluate
from app.repositories import regions as region_repo
from app.schemas.loan import (
    LoanEstimateRequest,
    LoanEstimateResponse,
    LoanOptionsRequest,
    LoanOptionsResponse,
    PolicyOption,
    RegulatedArea,
    RegulatedAreasResponse,
    SourceItem,
)

logger = logging.getLogger(__name__)

# 기본 금리: 한국은행 주담대 평균 금리(월). 12시간마다 한 번만 받고, 못 받으면 규칙 파일의 임시값
_RATE_TTL_S = 12 * 3600
_rate_cache: dict[str, tuple[float, float, str]] = {}  # "rate" → (받은 시각, 금리, 근거 문구)

__all__ = ["RuleError", "estimate", "load_rules", "options", "regulated_areas"]

# 바깥선 단순화(m). 시군구를 합친 바깥선이라 20m면 충분히 정확하다
_OUTLINE_TOL_M = 20.0
# (규칙 버전, 날짜) → 응답. 규칙이나 날짜가 바뀔 때만 다시 계산한다(합치는 계산이 1초 안팎)
_regulated_cache: dict[tuple[str, str], RegulatedAreasResponse] = {}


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


async def default_rate(defaults: dict[str, Any]) -> tuple[float, str]:
    """(기본 금리, 근거 문구). ECOS 키가 없거나 실패하면 규칙 파일 임시값."""
    cached = _rate_cache.get("rate")
    if cached and time.monotonic() - cached[0] < _RATE_TTL_S:
        return cached[1], cached[2]
    fallback = (float(defaults["rate"]), str(defaults.get("rate_note", "")))
    key = get_settings().ecos_api_key
    if key is None or not key.get_secret_value():
        return fallback
    today = datetime.now(KST).date()
    start = (today.replace(day=1) - timedelta(days=200)).strftime("%Y%m")
    try:
        async with httpx.AsyncClient() as http:
            v = await latest_monthly(
                http, key.get_secret_value(), *MORTGAGE_RATE, start, today.strftime("%Y%m")
            )
    except EcosError as e:
        logger.warning("기본 금리를 받지 못해 임시값을 씀: %s", e)
        return fallback
    # 화면에서 한 줄에 들어가게 짧게(사용자 요청 2026-11-26). 원 출처: 한국은행 예금은행 주택담보대출 금리(신규취급액)
    note = f"한국은행 주담대 평균 금리({v.ym[:4]}.{v.ym[4:]} 신규)"
    _rate_cache["rate"] = (time.monotonic(), round(v.value / 100, 4), note)
    return round(v.value / 100, 4), note


async def estimate(req: LoanEstimateRequest) -> LoanEstimateResponse:
    rules = load_rules()
    defaults = rules["defaults"]
    if req.rate is not None:
        rate, rate_note = req.rate, None
    else:
        rate, rate_note = await default_rate(defaults)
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
            no_home_household_head=req.no_home_household_head,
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
        rate_note=rate_note,
        rules_version=r.rules_version,
        as_of=on.isoformat(),
        notes=r.notes,
        sources=[SourceItem(title=s.title, url=s.url) for s in r.sources],
    )


# 계산기는 무주택·처분조건부 1주택만 다룬다. 틀린 숫자를 내지 않고 이유를 알린다(예산 패널·상담 같은 문구)
OWNER_BANK_NOTE = "집을 유지한 채 추가로 사면 수도권·규제지역은 주택담보대출이 막혀 있어(LTV 0%) 계산하지 않았습니다."


async def options(req: LoanOptionsRequest) -> LoanOptionsResponse:
    """은행 주담대 + 상황에 맞는 정책대출(specs/003). 은행 계산의 차주 유형은 상황에서 한 곳에서만 끌어낸다."""
    rules = load_rules()
    s = req.situation
    on = datetime.now(KST).date()
    common = req.model_dump(exclude={"situation"})
    bank: LoanEstimateResponse | None = None
    bank_note: str | None = None
    if s.home in (HomeStatus.ONE_HOME, HomeStatus.MULTI):
        bank_note = OWNER_BANK_NOTE
    else:
        no_home = s.home is HomeStatus.NO_HOME
        bank = await estimate(
            LoanEstimateRequest(
                **common,
                buyer=Buyer.FIRST_HOME if s.first_home is True and no_home else Buyer.NO_HOME,
                no_home_household_head=no_home and s.household_head is True,
            )
        )
    years = req.years or int(rules["defaults"]["years"])
    results = evaluate(
        LoanInput(
            region_code=req.region_code,
            savings=req.savings,
            annual_income=req.annual_income,
            other_monthly_payment=req.other_monthly_payment,
            years=years,
        ),
        Situation(**s.model_dump()),
        rules,
        on,
    )
    policy = [
        PolicyOption(
            key=r.key,
            name=r.name,
            family="didimdol" if r.family == "didimdol" else "bogeumjari",
            status=r.status,
            reasons=r.reasons,
            max_price=r.max_price,
            loan=r.loan,
            binding=r.binding,
            ltv_rate=r.ltv_rate,
            limit=r.limit,
            rate=r.rate,
            years=r.years,
            monthly_payment=r.monthly_payment,
            notes=r.notes,
            sources=[SourceItem(title=x.title, url=x.url) for x in r.sources],
            max_area_m2=r.max_area_m2,
        )
        for r in results
    ]
    candidates = [("bank", bank.max_price)] if bank else []
    candidates += [(p.key, p.max_price or 0) for p in policy if p.status is Status.OK]
    candidates = [
        c for c in candidates if c[1] > 0
    ]  # 0원은 '가장 유리'가 아니다(모은 돈·소득이 0일 때)
    best = max(candidates, key=lambda c: c[1])[0] if candidates else None
    return LoanOptionsResponse(
        bank=bank,
        bank_note=bank_note,
        policy=policy,
        best=best,
        as_of=on.isoformat(),
        rules_version=str(rules["version"]),
    )


def _region_code(prefix: str) -> str:
    """코드 앞자리 → 그 지역 행 코드(시도 2자리, 시군구 5자리)."""
    return prefix.ljust(10, "0")


async def regulated_areas(session: AsyncSession) -> RegulatedAreasResponse:
    rules = load_rules()
    on = datetime.now(KST).date()
    key = (str(rules["version"]), on.isoformat())
    if key in _regulated_cache:
        return _regulated_cache[key]
    sources = rules["sources"]
    active = [
        r
        for r in rules["areas"]["regulated"]
        if date_from(r["from"]) <= on and (r.get("to") is None or on <= date_from(r["to"]))
    ]
    # 규제지역 LTV 안내: 무주택 기본과 함께 더 높은 단계(서민·실수요자)·생애최초도 보여 준다
    # (40%만 보이면 해당하는 사람이 한도를 낮게 오해한다, 2026-11-27)
    regulated_ltv = [
        x
        for x in rules["ltv"]
        if x["area"] == "regulated"
        and date_from(x["from"]) <= on
        and (x.get("to") is None or on <= date_from(x["to"]))
    ]
    base = next(x for x in regulated_ltv if x["buyer"] == "no_home" and "tier" not in x)
    better = [
        f"{'서민·실수요자' if x.get('tier') == 'low_income_owner' else '생애최초'} {round(x['rate'] * 100)}%"
        for x in regulated_ltv
        if x is not base and x["buyer"] in ("no_home", "first_home")
    ]
    caps = next(c for c in rules["loan_caps"] if "regulated" in c["areas"])["brackets"]
    cap_text = "·".join(f"{b['cap'] // 100_000_000}억" for b in caps)
    geo = await region_repo.union_outline_geojson(
        session, [_region_code(r["prefix"]) for r in active], _OUTLINE_TOL_M
    )
    resp = RegulatedAreasResponse(
        as_of=on.isoformat(),
        rules_version=str(rules["version"]),
        items=[
            RegulatedArea(
                prefix=r["prefix"],
                name=r["name"],
                since=r["from"],
                designations=list(r.get("designations", [])),
                source=SourceItem(**sources[r["source"]]),
            )
            for r in active
        ],
        ltv_note=f"무주택 LTV {round(base['rate'] * 100)}%"
        + (f"({'·'.join(better)})" if better else "")
        + f", 대출 총액 한도 {cap_text}(집값 구간별)",
        outline=json.loads(geo) if geo else None,
    )
    _regulated_cache.clear()
    _regulated_cache[key] = resp
    return resp


def date_from(s: str) -> date:
    return date.fromisoformat(s)
