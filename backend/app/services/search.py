"""동네·단지 검색 (use case)."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.housing import RegionLevel
from app.domain.search import MIN_QUERY_LENGTH, like_pattern, normalize_query, rank
from app.repositories import search as repo
from app.schemas.search import SearchItem, SearchResponse

_LEVEL_ORDER = {RegionLevel.DONG: 0, RegionLevel.SIGUNGU: 1, RegionLevel.SIDO: 2}


def _bbox(
    xmin: float | None, ymin: float | None, xmax: float | None, ymax: float | None
) -> list[float] | None:
    if None in (xmin, ymin, xmax, ymax):
        return None
    return [round(float(v), 5) for v in (xmin, ymin, xmax, ymax)]  # type: ignore[arg-type]


async def search(session: AsyncSession, raw_query: str, *, limit: int = 8) -> SearchResponse:
    query = normalize_query(raw_query)
    if len(query) < MIN_QUERY_LENGTH:
        return SearchResponse(query=query, items=[])
    pattern = like_pattern(query)

    regions = await repo.search_regions(session, pattern, limit)
    regions.sort(key=lambda r: (rank(r[2], query, is_region=True), _LEVEL_ORDER[r[1]], len(r[3])))
    region_items = [
        SearchItem(
            kind="region",
            code=code,
            level=level,
            name=name,
            subtitle=full_name.rsplit(" ", 1)[0] if " " in full_name else "",
            bbox=_bbox(x0, y0, x1, y1),
        )  # fmt: skip
        for code, level, name, full_name, x0, y0, x1, y1 in regions
    ]

    complexes = await repo.search_complexes(session, pattern, limit)
    complexes.sort(key=lambda c: (rank(c[0], query), len(c[0])))
    complex_items = [
        SearchItem(
            kind="complex",
            code=dong_code,
            level=RegionLevel.DONG,
            name=name,
            subtitle=f"{repo.HOUSING_LABEL[htype]} · {dong_full}",
            housing_type=htype,
            bbox=_bbox(x0, y0, x1, y1),
        )  # fmt: skip
        for name, htype, dong_code, dong_full, x0, y0, x1, y1 in complexes
    ]

    # 순위가 높은 쪽을 먼저, 순위가 같으면 동네를 단지보다 먼저 보여 준다.
    merged = sorted(
        [(rank(i.name, query, is_region=True), 0, n, i) for n, i in enumerate(region_items)]
        + [(rank(i.name, query), 1, n, i) for n, i in enumerate(complex_items)],
        key=lambda t: (t[0], t[1], t[2]),
    )
    return SearchResponse(query=query, items=[t[3] for t in merged][:limit])
