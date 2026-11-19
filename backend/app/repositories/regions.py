"""행정구역 테이블 읽기·쓰기."""

from collections.abc import Sequence

from sqlalchemy import exists, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.domain.housing import RegionLevel
from app.domain.regions import RegionIndex, RegionRow
from app.models import Region

# asyncpg는 한 문장에 넣을 수 있는 값 개수에 한도(32767)가 있어 나눠서 넣는다. 행당 값 5개.
_BATCH = 5000


async def upsert_regions(
    session: AsyncSession, rows: Sequence[tuple[str, RegionLevel, str, str, str | None]]
) -> int:
    """(code, level, name, full_name, parent_code) 목록을 저장한다. 같은 코드는 새 값으로 덮어쓴다.

    부모 지역이 먼저 들어가야 외래키(parent_code)가 맞으므로, 호출하는 쪽이 상위 단계부터 정렬해 넘긴다.
    """
    for i in range(0, len(rows), _BATCH):
        chunk = rows[i : i + _BATCH]
        stmt = insert(Region).values(
            [
                {"code": c, "level": lv, "name": n, "full_name": f, "parent_code": p}
                for c, lv, n, f, p in chunk
            ]
        )
        stmt = stmt.on_conflict_do_update(
            index_elements=["code"],
            set_={
                "level": stmt.excluded.level,
                "name": stmt.excluded.name,
                "full_name": stmt.excluded.full_name,
                "parent_code": stmt.excluded.parent_code,
            },
        )
        await session.execute(stmt)
    return len(rows)


async def load_region_index(session: AsyncSession) -> RegionIndex:
    rows = await session.execute(select(Region.code, Region.full_name))
    return RegionIndex(RegionRow(code, full_name) for code, full_name in rows)


async def list_trade_sigungu_codes(session: AsyncSession) -> list[str]:
    """실거래 API에 넣을 시·군·구 코드 5자리 목록.

    읍·면·동을 직접 거느린 시·군·구만 고른다. 구가 있는 시(예: 수원시 41110)는 빼고 그 아래 구
    (장안구 41111 등)를 넣는다. 실거래 API는 구 코드로 요청해야 하기 때문이다.
    """
    child = aliased(Region)
    stmt = (
        select(Region.code)
        .where(
            Region.level == RegionLevel.SIGUNGU,
            exists().where(child.parent_code == Region.code, child.level == RegionLevel.DONG),
        )
        .order_by(Region.code)
    )
    return [code[:5] for code in (await session.scalars(stmt)).all()]


async def get_region(session: AsyncSession, code: str) -> Region | None:
    return await session.get(Region, code)
