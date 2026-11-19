"""생활 시설 마커 (use case, T-010)."""

from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.facilities import FacilityKind
from app.repositories import facilities as repo
from app.schemas.facilities import FacilityMarker, FacilityMarkersResponse

MAX_MARKERS = 500  # 한 화면 상한(지도가 아이콘으로 덮이지 않게)
MAX_BBOX_DEGREES = 0.25  # 단지 마커와 같은 범위 상한(약 20~28km)


class BBoxTooLargeError(ValueError):
    pass


async def get_markers(
    session: AsyncSession,
    *,
    bbox: tuple[float, float, float, float],
    kinds: Sequence[FacilityKind],
) -> FacilityMarkersResponse:
    west, south, east, north = bbox
    if not (west < east and south < north):
        raise BBoxTooLargeError("범위가 올바르지 않습니다(서 < 동, 남 < 북).")
    if east - west > MAX_BBOX_DEGREES or north - south > MAX_BBOX_DEGREES:
        raise BBoxTooLargeError("범위가 너무 넓습니다. 지도를 더 확대해 주세요.")
    if not kinds:
        return FacilityMarkersResponse(items=[], truncated=False)
    rows = await repo.markers(session, bbox=bbox, kinds=kinds, limit=MAX_MARKERS)
    items = [
        FacilityMarker(
            id=fid, kind=kind, category=category, name=name, lng=round(lng, 6), lat=round(lat, 6)
        )
        for fid, kind, category, name, lng, lat in rows[:MAX_MARKERS]
    ]
    return FacilityMarkersResponse(items=items, truncated=len(rows) > MAX_MARKERS)
