"""단지 마커·단지 상세 API. 로그인 없이 쓴다(spec G2)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.domain.bbox import parse_bbox
from app.domain.housing import HousingType
from app.schemas.complexes import ComplexDetailResponse, ComplexMarkersResponse
from app.services.complexes import get_complex, get_markers

router = APIRouter(tags=["complexes"])


@router.get("/complexes", response_model=ComplexMarkersResponse)
async def complex_markers(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    bbox: Annotated[str, Query(description="화면 범위 '서,남,동,북'(경도·위도)", max_length=100)],
    type: Annotated[HousingType, Query()] = HousingType.APARTMENT,  # noqa: A002
) -> ComplexMarkersResponse:
    result = await get_markers(session, bbox=parse_bbox(bbox), housing_type=type)
    response.headers["Cache-Control"] = "public, max-age=600"
    return result


@router.get("/complexes/{complex_id}", response_model=ComplexDetailResponse)
async def complex_detail(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    complex_id: Annotated[int, Path(ge=1)],
) -> ComplexDetailResponse:
    result = await get_complex(session, complex_id)
    response.headers["Cache-Control"] = "public, max-age=600"
    return result
