"""생활 시설(학교·병원·마트) 마커 API. 로그인 없이 쓴다(T-010)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.domain.bbox import parse_bbox
from app.domain.facilities import FacilityKind
from app.schemas.facilities import FacilityMarkersResponse
from app.services.facilities import get_markers

router = APIRouter(tags=["facilities"])


@router.get("/facilities", response_model=FacilityMarkersResponse)
async def facility_markers(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    bbox: Annotated[str, Query(description="화면 범위 '서,남,동,북'(경도·위도)", max_length=100)],
    kinds: Annotated[
        list[FacilityKind],
        Query(description="보여 줄 종류. 여러 번 줄 수 있다(kinds=school&kinds=store)"),
    ],
) -> FacilityMarkersResponse:
    result = await get_markers(session, bbox=parse_bbox(bbox), kinds=kinds)
    response.headers["Cache-Control"] = "public, max-age=3600"
    return result
