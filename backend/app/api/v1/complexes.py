"""단지 마커·단지 상세 API. 로그인 없이 쓴다(spec G2)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.domain.housing import HousingType
from app.schemas.complexes import ComplexDetailResponse, ComplexMarkersResponse
from app.services.complexes import BBoxTooLargeError, ComplexNotFoundError, get_complex, get_markers

router = APIRouter(tags=["complexes"])


def _parse_bbox(raw: str) -> tuple[float, float, float, float]:
    try:
        w, s, e, n = (float(v) for v in raw.split(","))
    except ValueError:
        raise HTTPException(
            status_code=422, detail="bbox는 '서,남,동,북' 숫자 4개여야 합니다."
        ) from None
    return w, s, e, n


@router.get("/complexes", response_model=ComplexMarkersResponse)
async def complex_markers(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    bbox: Annotated[str, Query(description="화면 범위 '서,남,동,북'(경도·위도)", max_length=100)],
    type: Annotated[HousingType, Query()] = HousingType.APARTMENT,  # noqa: A002
) -> ComplexMarkersResponse:
    try:
        result = await get_markers(session, bbox=_parse_bbox(bbox), housing_type=type)
    except BBoxTooLargeError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    response.headers["Cache-Control"] = "public, max-age=600"
    return result


@router.get("/complexes/{complex_id}", response_model=ComplexDetailResponse)
async def complex_detail(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    complex_id: Annotated[int, Path(ge=1)],
) -> ComplexDetailResponse:
    try:
        result = await get_complex(session, complex_id)
    except ComplexNotFoundError as e:
        raise HTTPException(status_code=404, detail="단지를 찾을 수 없습니다.") from e
    response.headers["Cache-Control"] = "public, max-age=600"
    return result
