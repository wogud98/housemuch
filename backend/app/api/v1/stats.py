"""지도 색칠용 시세 API. 로그인 없이 쓴다(spec G2)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.domain.housing import HousingType, RegionLevel
from app.schemas.stats import MapStatsResponse
from app.services.stats import NoStatsError, get_map_stats

router = APIRouter(tags=["stats"])


@router.get("/stats", response_model=MapStatsResponse)
async def map_stats(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    level: Annotated[RegionLevel, Query(description="sido·sigungu·dong")] = RegionLevel.SIDO,
    type: Annotated[HousingType, Query(description="주택 유형")] = HousingType.APARTMENT,  # noqa: A002  쿼리 이름이 type
    base_ym: Annotated[
        str | None, Query(pattern=r"^\d{6}$", description="기준 월 YYYYMM. 비우면 가장 최근")
    ] = None,
) -> MapStatsResponse:
    if level is RegionLevel.RI:
        raise HTTPException(status_code=422, detail="리 단위 시세는 제공하지 않습니다.")
    try:
        result = await get_map_stats(session, level=level, housing_type=type, base_ym=base_ym)
    except NoStatsError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    # 시세는 하루에 한 번 바뀐다. 브라우저·CloudFront가 10분 동안 재사용하게 해 서버 부담을 줄인다.
    response.headers["Cache-Control"] = "public, max-age=600"
    return result
