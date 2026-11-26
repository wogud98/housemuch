"""한 달 거래가 많아도 저장된다(asyncpg 값 자리 32,767개 한도를 넘지 않게 나눠 씀, 2026-11-26 일괄 수집 멈춤 수정)."""

from datetime import date
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.housing import HousingType, RegionLevel
from app.domain.trade_mapping import TradeRecord
from app.domain.trade_parsing import DealKind
from app.models import RawTrade, Region, Trade
from app.repositories import trades as repo

DONG = "3020011100"


async def test_many_trades_in_one_month_are_saved_in_chunks(session: AsyncSession) -> None:
    for code, level, name, parent in (
        ("3000000000", RegionLevel.SIDO, "대전광역시", None),
        ("3020000000", RegionLevel.SIGUNGU, "유성구", "3000000000"),
        (DONG, RegionLevel.DONG, "봉명동", "3020000000"),
    ):
        session.add(Region(code=code, level=level, name=name, full_name=name, parent_code=parent))
    raw = RawTrade(source_api="test", sigungu_code="30200", deal_ym="209912", page=1, payload={})
    session.add(raw)
    await session.flush()
    n = repo.CHUNK_ROWS + 500  # 2,500줄 × 14열 = 35,000 값 자리 > 32,767
    records = [
        TradeRecord(
            identity=f"t{i}",
            dedup_key=f"chunk-{i}",
            housing_type=HousingType.APARTMENT,
            region_code=DONG,
            complex_name=f"단지{i % 2600}",
            jibun=str(i),
            build_year=2000,
            deal_date=date(2099, 12, 1),
            price_krw=100_000_000 + i,
            area_m2=Decimal("84.00"),
            plot_area_m2=None,
            total_floor_area_m2=None,
            floor=1,
            deal_kind=DealKind.BROKERED,
            canceled=False,
            canceled_on=None,
        )  # fmt: skip
        for i in range(n)
    ]
    complex_ids = await repo.upsert_complexes(session, records)
    assert len(complex_ids) == n  # 단지도 2,500곳 — 나눠 저장·조회
    assert (
        await repo.upsert_trades(session, records, raw_trade_id=raw.id, complex_ids=complex_ids)
        == n
    )
    saved = await session.scalar(
        select(func.count()).select_from(Trade).where(Trade.dedup_key.like("chunk-%"))
    )
    assert saved == n
