"""생활 시설 마커 (use case, T-010)."""

from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.bbox import check_bbox
from app.domain.facilities import FacilityKind
from app.repositories import facilities as repo
from app.schemas.facilities import FacilityMarker, FacilityMarkersResponse

MAX_MARKERS = 500  # 한 화면 상한(지도가 아이콘으로 덮이지 않게)


async def get_markers(
    session: AsyncSession,
    *,
    bbox: tuple[float, float, float, float],
    kinds: Sequence[FacilityKind],
) -> FacilityMarkersResponse:
    check_bbox(bbox)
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
