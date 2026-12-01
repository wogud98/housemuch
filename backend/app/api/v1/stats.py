"""지도 색칠용 시세 API. 로그인 없이 쓴다(spec G2)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import InvalidRequestError
from app.db.redis import CacheKV, redis_dep
from app.db.session import get_session
from app.domain.housing import HousingType, RegionLevel
from app.schemas.stats import AffordableResponse, MapStatsResponse, Metric
from app.services.stats import get_affordable, get_map_stats

router = APIRouter(tags=["stats"])


def _reject_ri(level: RegionLevel) -> None:
    """리(里) 단위는 거래가 적어 시세를 내지 않는다(두 경로 같은 문구, 2026-11-27 통일)."""
    if level is RegionLevel.RI:
        raise InvalidRequestError("리 단위 시세는 제공하지 않습니다.")


@router.get("/stats", response_model=MapStatsResponse)
async def map_stats(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    level: Annotated[RegionLevel, Query(description="sido·sigungu·dong")] = RegionLevel.SIDO,
    type: Annotated[HousingType, Query(description="주택 유형")] = HousingType.APARTMENT,  # noqa: A002  쿼리 이름이 type
    base_ym: Annotated[
        str | None, Query(pattern=r"^\d{6}$", description="기준 월 YYYYMM. 비우면 가장 최근")
    ] = None,
    metric: Annotated[
        Metric | None,
        Query(
            description="대표값: median_price_krw(거래가 중위값)·median_per_m2(㎡당 중위가). 비우면 유형별 기본"
        ),
    ] = None,
) -> MapStatsResponse:
    _reject_ri(level)
    result = await get_map_stats(
        session, level=level, housing_type=type, base_ym=base_ym, metric=metric
    )
    # 시세는 하루에 한 번 바뀐다. 브라우저·CloudFront가 10분 동안 재사용하게 해 서버 부담을 줄인다.
    response.headers["Cache-Control"] = "public, max-age=600"
    return result


MAX_PRICE = 10**12  # 1조원(입력 실수 방지)


@router.get("/stats/affordable", response_model=AffordableResponse)
async def affordable(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    kv: Annotated[CacheKV, Depends(redis_dep)],
    max_regulated: Annotated[int, Query(ge=0, le=MAX_PRICE, description="규제지역 최대 집값(원)")],
    max_capital: Annotated[
        int, Query(ge=0, le=MAX_PRICE, description="수도권 비규제 최대 집값(원)")
    ],
    max_local: Annotated[int, Query(ge=0, le=MAX_PRICE, description="지방 최대 집값(원)")],
    level: Annotated[RegionLevel, Query(description="sido·sigungu·dong")] = RegionLevel.SIDO,
    type: Annotated[HousingType, Query(description="주택 유형")] = HousingType.APARTMENT,  # noqa: A002  쿼리 이름이 type
    min_area_m2: Annotated[
        int | None, Query(ge=1, le=1000, description="이 면적(㎡) 이상 거래만. 비우면 전체")
    ] = None,
    capped_area_m2: Annotated[
        int | None,
        Query(
            ge=1,
            le=1000,
            description="면적 상한이 있는 대출(디딤돌 85㎡)의 상한. capped_max_*와 함께",
        ),
    ] = None,
    capped_max_regulated: Annotated[int | None, Query(ge=0, le=MAX_PRICE)] = None,
    capped_max_capital: Annotated[int | None, Query(ge=0, le=MAX_PRICE)] = None,
    capped_max_local: Annotated[int | None, Query(ge=0, le=MAX_PRICE)] = None,
) -> AffordableResponse:
    """살 수 있는 곳 히트맵: 지역마다 최근 12개월 거래 중 최대 집값 이하 거래 비율. 개인 소득·자산은 받지 않는다(최대 집값만).

    capped_*: 면적 상한 이하 거래는 그 대출의 최대 집값까지 더 센다(넷 다 있어야 쓴다).
    """
    _reject_ri(level)
    capped = None
    caps = (capped_max_regulated, capped_max_capital, capped_max_local)
    if capped_area_m2 is not None or any(c is not None for c in caps):
        if (
            capped_area_m2 is None
            or capped_max_regulated is None
            or capped_max_capital is None
            or capped_max_local is None
        ):
            raise InvalidRequestError("capped_area_m2와 capped_max_*는 함께 보내야 합니다.")
        capped = {
            "regulated": capped_max_regulated,
            "capital": capped_max_capital,
            "local": capped_max_local,
        }
    result = await get_affordable(
        session,
        level=level,
        housing_type=type,
        max_price={"regulated": max_regulated, "capital": max_capital, "local": max_local},
        min_area_m2=min_area_m2,
        capped_max_price=capped,
        capped_area_m2=capped_area_m2,
        kv=kv,
    )
    response.headers["Cache-Control"] = "public, max-age=600"
    return result
