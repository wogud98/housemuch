"""과거 실거래 옮기기(services/history_transfer): 원본 페이지·단지 좌표를 내보내 다른 DB에서 같은 길로 다시 넣는다."""

from pathlib import Path

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.datago import DatagoClient
from app.domain.housing import HousingType
from app.models import Complex, RawTrade, Trade
from app.services.history_transfer import export_history, import_history
from app.services.ingest import ingest_month, sync_regions
from tests.integration.test_ingest_db import client  # noqa: F401  가짜 공공데이터포털


async def _trades(session: AsyncSession) -> list[tuple[str, int, str | None]]:
    """비교용: (dedup_key, 가격, 단지 이름) — 단지 번호는 DB마다 달라서 이름으로."""
    rows = await session.execute(
        select(Trade.dedup_key, Trade.price_krw, Complex.name)
        .outerjoin(Complex, Complex.id == Trade.complex_id)
        .order_by(Trade.dedup_key)
    )
    return [tuple(r) for r in rows.all()]  # type: ignore[misc]


async def test_export_then_import_into_an_empty_db_gives_the_same_trades(
    session: AsyncSession,
    client: DatagoClient,  # noqa: F811
    tmp_path: Path,
) -> None:
    await sync_regions(session, client)
    await ingest_month(session, client, HousingType.APARTMENT, "30200", "202610")
    await ingest_month(session, client, HousingType.DETACHED, "43730", "202610")
    before = await _trades(session)
    apt = await session.scalar(select(Complex).where(Complex.housing_type == HousingType.APARTMENT))
    assert apt is not None
    await session.execute(
        update(Complex)
        .where(Complex.id == apt.id)
        .values(
            location=func.ST_SetSRID(func.ST_MakePoint(127.35, 36.36), 4326), geocode_status="ok"
        )
    )
    apt_name = apt.name

    out = tmp_path / "history.jsonl.gz"
    ex = await export_history(session, out, from_ym="202610", to_ym="202610")
    assert ex.pages == 2 and ex.complexes == 1

    # 받는 쪽(운영)처럼: 거래·원본·단지가 없는 DB
    await session.execute(delete(Trade))
    await session.execute(delete(RawTrade))
    await session.execute(delete(Complex))
    await session.commit()

    im = await import_history(session, out)
    assert (im.months_done, im.months_skipped, im.deal_yms) == (2, 0, {"202610"})
    assert await _trades(session) == before  # 매일 수집과 같은 길: 같은 거래·같은 키·같은 단지
    # 과거 거래라 '처음 본 때'는 없다(즐겨찾기 NEW 아님)
    assert await session.scalar(select(func.count()).where(Trade.first_seen_at.is_not(None))) == 0
    # 단지 좌표도 옮겨져 받는 쪽에서 다시 찾지 않는다
    moved = await session.scalar(select(Complex).where(Complex.name == apt_name))
    assert moved is not None and moved.location is not None and moved.geocode_status == "ok"
    assert im.complexes_located == 1

    # 다시 돌려도 이미 있는 달은 건너뛰고 좌표도 덮어쓰지 않는다
    again = await import_history(session, out)
    assert (again.months_done, again.months_skipped, again.complexes_located) == (0, 2, 0)
    assert await _trades(session) == before
