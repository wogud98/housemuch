"""동네 상세 API. 로그인 없이 쓴다(spec G2)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.domain.housing import HousingType
from app.schemas.regions import RegionDetailResponse
from app.services.regions import RegionNotFoundError, get_region_detail

router = APIRouter(tags=["regions"])


@router.get("/regions/{code}", response_model=RegionDetailResponse)
async def region_detail(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    code: Annotated[str, Path(pattern=r"^\d{10}$", description="법정동 코드 10자리")],
    type: Annotated[HousingType, Query(description="주택 유형")] = HousingType.APARTMENT,  # noqa: A002
) -> RegionDetailResponse:
    try:
        result = await get_region_detail(session, code=code, housing_type=type)
    except RegionNotFoundError as e:
        raise HTTPException(status_code=404, detail=f"지역을 찾을 수 없습니다: {e}") from e
    response.headers["Cache-Control"] = "public, max-age=600"
    return result
