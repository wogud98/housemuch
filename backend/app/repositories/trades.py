"""실거래 원본·정제 거래·단지 테이블 쓰기."""

from collections.abc import Sequence
from datetime import date
from typing import Any

from sqlalchemy import delete, exists, func, select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.housing import HousingType, code_range
from app.domain.trade_mapping import TradeRecord
from app.models import Complex, RawTrade, Region, Trade


async def save_raw_page(
    session: AsyncSession,
    *,
    source_api: str,
    sigungu_code: str,
    deal_ym: str,
    page: int,
    payload: dict[str, Any],
) -> int:
    """API 응답 한 페이지를 원본 그대로 저장하고 id를 돌려준다. 같은 페이지를 다시 받으면 덮어쓴다."""
    insert_stmt = insert(RawTrade).values(
        source_api=source_api,
        sigungu_code=sigungu_code,
        deal_ym=deal_ym,
        page=page,
        payload=payload,
    )
    stmt = insert_stmt.on_conflict_do_update(
        index_elements=["source_api", "sigungu_code", "deal_ym", "page"],
        set_={"payload": insert_stmt.excluded.payload, "fetched_at": func.now()},
    ).returning(RawTrade.id)
    raw_id: int = (await session.execute(stmt)).scalar_one()
    return raw_id


ComplexKey = tuple[str, str, str, str]  # (주택 유형, 법정동 코드, 단지명, 지번)


async def has_raw_page(
    session: AsyncSession, source_api: str, sigungu_code: str, deal_ym: str
) -> bool:
    """이미 받아 둔 달인지 확인한다. 일괄 수집을 중간에 멈췄다가 이어 받을 때 쓴다."""
    stmt = select(
        exists().where(
            RawTrade.source_api == source_api,
            RawTrade.sigungu_code == sigungu_code,
            RawTrade.deal_ym == deal_ym,
        )
    )
    return bool(await session.scalar(stmt))


async def upsert_complexes(
    session: AsyncSession, records: Sequence[TradeRecord]
) -> dict[ComplexKey, int]:
    """거래에 나온 단지를 저장하고 (유형, 법정동 코드, 단지명, 지번) → complex id 사전을 돌려준다."""
    keys = {
        (r.housing_type, r.region_code, r.complex_name, r.jibun): r.build_year
        for r in records
        if r.complex_name
    }
    if not keys:
        return {}
    stmt = insert(Complex).values(
        [
            {"housing_type": h, "region_code": rc, "name": n, "jibun": j, "build_year": by}
            for (h, rc, n, j), by in keys.items()
        ]
    )
    # 이미 있는 단지는 건드리지 않는다(위치 등 나중에 채운 값을 덮어쓰지 않기 위해).
    await session.execute(
        stmt.on_conflict_do_nothing(index_elements=["housing_type", "region_code", "name", "jibun"])
    )
    rows = await session.execute(
        select(
            Complex.id, Complex.housing_type, Complex.region_code, Complex.name, Complex.jibun
        ).where(
            tuple_(Complex.housing_type, Complex.region_code, Complex.name, Complex.jibun).in_(
                list(keys)
            )
        )
    )
    return {(str(h), rc, n, j): cid for cid, h, rc, n, j in rows}


async def delete_month(
    session: AsyncSession, housing_type: HousingType, sigungu_code: str, deal_ym: str
) -> int:
    """한 유형·한 시·군·구·한 달의 거래를 모두 지운다. 새로 받은 전체로 교체하기 직전에 부른다."""
    year, month = int(deal_ym[:4]), int(deal_ym[4:])
    start = date(year, month, 1)
    end = date(year + month // 12, month % 12 + 1, 1)
    result = await session.execute(
        delete(Trade).where(
            Trade.housing_type == housing_type,
            Trade.region_code.between(*code_range(sigungu_code)),
            Trade.deal_date >= start,
            Trade.deal_date < end,
        )
    )
    return int(result.rowcount or 0)  # type: ignore[attr-defined]


async def upsert_trades(
    session: AsyncSession,
    records: Sequence[TradeRecord],
    *,
    raw_trade_id: int,
    complex_ids: dict[ComplexKey, int],
) -> int:
    """정제 거래를 저장한다. 보통은 delete_month 직후라 새로 넣기만 한다.

    dedup_key가 이미 있으면(같은 달을 지우지 않고 다시 넣는 경우) 바뀔 수 있는 값만 갱신한다.
    """
    if not records:
        return 0
    unique = {r.dedup_key: r for r in records}
    if len(unique) != len(records):
        raise ValueError("dedup_key가 겹칩니다. assign_dedup_keys를 먼저 거쳐야 합니다.")
    values = [
        {
            "dedup_key": r.dedup_key,
            "housing_type": r.housing_type,
            "region_code": r.region_code,
            "complex_id": complex_ids.get(
                (str(r.housing_type), r.region_code, r.complex_name or "", r.jibun)
            ),
            "deal_date": r.deal_date,
            "price_krw": r.price_krw,
            "area_m2": r.area_m2,
            "plot_area_m2": r.plot_area_m2,
            "total_floor_area_m2": r.total_floor_area_m2,
            "floor": r.floor,
            "deal_kind": r.deal_kind,
            "canceled": r.canceled,
            "canceled_on": r.canceled_on,
            "raw_trade_id": raw_trade_id,
        }
        for r in unique.values()
    ]
    stmt = insert(Trade).values(values)
    stmt = stmt.on_conflict_do_update(
        index_elements=["dedup_key"],
        # 해제 여부와 거래 유형은 나중에 바뀔 수 있다(신고 후 해제, 정정).
        set_={
            "canceled": stmt.excluded.canceled,
            "canceled_on": stmt.excluded.canceled_on,
            "deal_kind": stmt.excluded.deal_kind,
            "complex_id": stmt.excluded.complex_id,
            "raw_trade_id": stmt.excluded.raw_trade_id,
            "updated_at": func.now(),
        },
    )
    await session.execute(stmt)
    return len(values)


async def recent_trades(
    session: AsyncSession, *, code_prefix: str, housing_type: HousingType, limit: int = 10
) -> list[tuple[Trade, str | None, str]]:
    """지역(하위 지역 포함)의 최근 거래. (거래, 단지명, 읍·면·동 이름) 목록, 최신순.

    해제된 거래는 뺀다. 화면에 "이 가격에 팔렸다"고 보여 주면 안 되기 때문이다.
    """
    # 리 단위 거래도 읍·면·동 이름으로 보여 주려고 앞 8자리 + "00"으로 맞춰 지역 이름을 붙인다.
    dong_code = func.rpad(func.left(Trade.region_code, 8), 10, "0")
    stmt = (
        select(Trade, Complex.name, Region.name)
        .outerjoin(Complex, Complex.id == Trade.complex_id)
        .join(Region, Region.code == dong_code)
        .where(
            Trade.region_code.between(*code_range(code_prefix)),
            Trade.housing_type == housing_type,
            Trade.canceled.is_(False),
        )
        .order_by(Trade.deal_date.desc(), Trade.id.desc())
        .limit(limit)
    )
    return [(t, cname, dname) for t, cname, dname in (await session.execute(stmt)).all()]
