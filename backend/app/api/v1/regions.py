"""동네 상세 API. 로그인 없이 쓴다(spec G2)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.domain.housing import HousingType
from app.schemas.regions import OutlineLodName, RegionDetailResponse, RegionOutlineResponse
from app.services.regions import get_region_detail, get_region_outline

router = APIRouter(tags=["regions"])


@router.get("/regions/{code}", response_model=RegionDetailResponse)
async def region_detail(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    code: Annotated[str, Path(pattern=r"^\d{10}$", description="법정동 코드 10자리")],
    type: Annotated[HousingType, Query(description="주택 유형")] = HousingType.APARTMENT,  # noqa: A002
) -> RegionDetailResponse:
    result = await get_region_detail(session, code=code, housing_type=type)
    response.headers["Cache-Control"] = "public, max-age=600"
    return result


@router.get("/regions/{code}/outline", response_model=RegionOutlineResponse)
async def region_outline(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    code: Annotated[str, Path(pattern=r"^\d{10}$", description="법정동 코드 10자리")],
    lod: Annotated[
        OutlineLodName | None,
        Query(description="이 한 벌만 받기(없으면 전부). 화면은 지금 확대 단계의 것만 받는다"),
    ] = None,
) -> RegionOutlineResponse:
    result = await get_region_outline(session, code, only=lod.value if lod else None)
    response.headers["Cache-Control"] = "public, max-age=86400"  # 경계는 행정구역 개편 때만 바뀐다
    return result
