"""생활 시설 저장·조회 (T-010)."""

from collections.abc import Sequence
from typing import Any

from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.facilities import FacilityKind, FacilityRecord, FacilitySource
from app.models import Facility


def _point(r: FacilityRecord) -> Any:
    """좌표 → WGS84 점. 다른 좌표계(예: 대규모점포 EPSG:5174)는 PostGIS가 바꾼다."""
    if r.lng is None or r.lat is None:
        return None
    point = func.ST_SetSRID(func.ST_MakePoint(r.lng, r.lat), r.srid)
    return point if r.srid == 4326 else func.ST_Transform(point, 4326)


async def upsert(session: AsyncSession, records: Sequence[FacilityRecord]) -> int:
    """(source, source_id)가 같으면 갱신, 없으면 추가. 저장한 행 수를 돌려준다."""
    if not records:
        return 0
    rows: list[dict[str, Any]] = [
        {
            "kind": r.kind,
            "category": r.category,
            "name": r.name,
            "address": r.address,
            "location": _point(r),
            "source": r.source,
            "source_id": r.source_id,
            "source_date": r.source_date,
        }
        for r in records
    ]
    stmt = insert(Facility).values(rows)
    stmt = stmt.on_conflict_do_update(
        constraint="uq_facilities_source_id",
        set_={
            c: stmt.excluded[c]
            for c in ("kind", "category", "name", "address", "location", "source_date")
        }
        | {"updated_at": func.now()},
    )
    await session.execute(stmt)
    return len(rows)


async def delete_missing(session: AsyncSession, source: FacilitySource, keep_ids: set[str]) -> int:
    """출처 전체를 다시 받은 뒤, 이번에 없던 시설(폐교·폐업 등)을 지운다."""
    existing = (
        await session.scalars(select(Facility.source_id).where(Facility.source == source))
    ).all()
    gone = [sid for sid in existing if sid not in keep_ids]
    for start in range(0, len(gone), 1000):
        chunk = gone[start : start + 1000]
        await session.execute(
            delete(Facility).where(Facility.source == source, Facility.source_id.in_(chunk))
        )
    return len(gone)


async def assign_region_codes(session: AsyncSession) -> int:
    """좌표로 법정동(읍·면·동) 코드를 채운다(경계 다각형 안에 든 점)."""
    result = await session.execute(
        text(
            """
            UPDATE facilities f SET region_code = r.code
            FROM regions r
            WHERE f.region_code IS NULL AND f.location IS NOT NULL
              AND r.level = 'dong' AND r.geom IS NOT NULL
              AND ST_Contains(r.geom, f.location)
            """
        )
    )
    return result.rowcount or 0  # type: ignore[attr-defined]


async def markers(
    session: AsyncSession,
    *,
    bbox: tuple[float, float, float, float],
    kinds: Sequence[FacilityKind],
    limit: int,
) -> list[tuple[int, FacilityKind, str, str, float, float]]:
    envelope = func.ST_MakeEnvelope(*bbox, 4326)
    stmt = (
        select(
            Facility.id,
            Facility.kind,
            Facility.category,
            Facility.name,
            func.ST_X(Facility.location),
            func.ST_Y(Facility.location),
        )
        .where(Facility.location.op("&&")(envelope), Facility.kind.in_(list(kinds)))
        .order_by(Facility.kind, Facility.category, Facility.id)
        .limit(limit + 1)
    )
    return [(r[0], r[1], r[2], r[3], r[4], r[5]) for r in (await session.execute(stmt)).all()]
