"""실거래 원본·정제 거래·단지 테이블 쓰기."""

from collections.abc import Sequence
from datetime import date, datetime
from typing import Any

from sqlalchemy import case, delete, exists, func, select, tuple_, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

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


# PostgreSQL 드라이버(asyncpg)는 한 질의에 값 자리를 32,767개까지만 받는다. 열이 14개인 거래는
# 한 번에 2,000줄씩 나눠 쓴다(큰 시·군·구의 한 달이 2,182줄을 넘어 일괄 수집이 멈춘 문제, 2026-11-26)
CHUNK_ROWS = 2000


def _chunks(items: Sequence[Any], size: int = CHUNK_ROWS) -> list[Sequence[Any]]:
    return [items[i : i + size] for i in range(0, len(items), size)]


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
    values = [
        {"housing_type": h, "region_code": rc, "name": n, "jibun": j, "build_year": by}
        for (h, rc, n, j), by in keys.items()
    ]
    # 이미 있는 단지는 건드리지 않는다(위치 등 나중에 채운 값을 덮어쓰지 않기 위해).
    for part in _chunks(values):
        await session.execute(
            insert(Complex)
            .values(list(part))
            .on_conflict_do_nothing(index_elements=["housing_type", "region_code", "name", "jibun"])
        )
    found: dict[ComplexKey, int] = {}
    for part in _chunks(list(keys)):
        rows = await session.execute(
            select(
                Complex.id, Complex.housing_type, Complex.region_code, Complex.name, Complex.jibun
            ).where(
                tuple_(Complex.housing_type, Complex.region_code, Complex.name, Complex.jibun).in_(
                    list(part)
                )
            )
        )
        found.update({(str(h), rc, n, j): cid for cid, h, rc, n, j in rows})
    return found


def _month(housing_type: HousingType, sigungu_code: str, deal_ym: str) -> list[Any]:
    """한 유형·한 시·군·구·한 달의 거래 조건(지우기·처음 본 때 읽기가 같은 범위를 쓰게 한 곳에)."""
    year, month = int(deal_ym[:4]), int(deal_ym[4:])
    start = date(year, month, 1)
    end = date(year + month // 12, month % 12 + 1, 1)
    return [
        Trade.housing_type == housing_type,
        Trade.region_code.between(*code_range(sigungu_code)),
        Trade.deal_date >= start,
        Trade.deal_date < end,
    ]


async def first_seen_map(
    session: AsyncSession, housing_type: HousingType, sigungu_code: str, deal_ym: str
) -> dict[str, datetime | None]:
    """지우기 전 그 달 거래의 dedup_key → 처음 본 때. 다시 넣을 때 이어 줘서 매일 모든 거래가 NEW가 되지 않게 한다."""
    rows = await session.execute(
        select(Trade.dedup_key, Trade.first_seen_at).where(
            *_month(housing_type, sigungu_code, deal_ym)
        )
    )
    return {k: v for k, v in rows.all()}


async def delete_month(
    session: AsyncSession, housing_type: HousingType, sigungu_code: str, deal_ym: str
) -> int:
    """한 유형·한 시·군·구·한 달의 거래를 모두 지운다. 새로 받은 전체로 교체하기 직전에 부른다."""
    result = await session.execute(
        delete(Trade).where(*_month(housing_type, sigungu_code, deal_ym))
    )
    return int(result.rowcount or 0)  # type: ignore[attr-defined]


async def upsert_trades(
    session: AsyncSession,
    records: Sequence[TradeRecord],
    *,
    raw_trade_id: int,
    complex_ids: dict[ComplexKey, int],
    first_seen: dict[str, datetime | None] | None = None,
    seen_now: datetime | None = None,
) -> int:
    """정제 거래를 저장한다. 보통은 delete_month 직후라 새로 넣기만 한다.

    dedup_key가 이미 있으면(같은 달을 지우지 않고 다시 넣는 경우) 바뀔 수 있는 값만 갱신한다(처음 본 때는 그대로).
    처음 본 때: first_seen(지우기 전 값)에 있으면 그 값, 없으면 seen_now(매일 재수집일 때만, 일괄 수집은 None).
    """
    first_seen = first_seen or {}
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
            "first_seen_at": first_seen[r.dedup_key] if r.dedup_key in first_seen else seen_now,
        }
        for r in unique.values()
    ]
    for part in _chunks(values):
        stmt = insert(Trade).values(list(part))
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


async def complexes_to_geocode(session: AsyncSession, limit: int) -> list[tuple[int, str, str]]:
    """아직 좌표 변환을 시도하지 않은 단지 (id, 지역 전체 이름, 지번). 거래가 많은 단지부터."""
    # 단지별 거래 수를 거래 표 한 번 읽기로 미리 묶는다.
    # (단지마다 따로 세는 상관 서브쿼리는 단지 6만 × 거래 28만이 되어 10분이 넘게 걸렸다, 2026-11-19)
    counts = (
        select(Trade.complex_id, func.count().label("n"))
        .where(Trade.complex_id.is_not(None))
        .group_by(Trade.complex_id)
        .subquery()
    )
    stmt = (
        select(Complex.id, Region.full_name, Complex.jibun)
        .join(Region, Region.code == Complex.region_code)
        .outerjoin(counts, counts.c.complex_id == Complex.id)
        .where(Complex.geocode_status.is_(None))
        .order_by(func.coalesce(counts.c.n, 0).desc(), Complex.id)
        .limit(limit)
    )
    return [(cid, full, jibun) for cid, full, jibun in (await session.execute(stmt)).all()]


async def save_complex_location(
    session: AsyncSession, complex_id: int, point: tuple[float, float] | None, tolerance_m: float
) -> str:
    """좌표를 검증해 저장하고 결과(ok/not_found/outside)를 돌려준다.

    검증: 좌표가 단지의 읍·면·동 경계에서 tolerance_m 안에 있어야 저장한다.
    (지번이 다른 지역의 같은 번지로 잘못 변환되는 경우를 거른다)
    """
    if point is None:
        status = "not_found"
        await session.execute(
            update(Complex)
            .where(Complex.id == complex_id)
            .values(geocode_status=status, geocoded_at=func.now())
        )
        return status
    lng, lat = point
    geom = func.ST_SetSRID(func.ST_Point(lng, lat), 4326)
    dong = aliased(Region)
    dong_code = func.rpad(func.left(Complex.region_code, 8), 10, "0")
    # geography로 바꿔 미터 단위 거리로 잰다.
    near = (
        select(func.ST_DWithin(func.Geography(dong.geom), func.Geography(geom), tolerance_m))
        .where(dong.code == dong_code)
        .correlate(Complex)
        .scalar_subquery()
    )
    ok = case((near.is_(True), True), else_=False)
    result = await session.execute(
        update(Complex)
        .where(Complex.id == complex_id)
        .values(
            location=case((ok, geom), else_=None),
            geocode_status=case((ok, "ok"), else_="outside"),
            geocoded_at=func.now(),
        )
        .returning(Complex.geocode_status)
    )
    return str(result.scalar_one())


def _window_start(today: date, months: int) -> date:
    idx = today.year * 12 + today.month - 1 - months
    return date(idx // 12, idx % 12 + 1, 1)


async def complex_markers(
    session: AsyncSession,
    *,
    bbox: tuple[float, float, float, float],
    housing_type: HousingType,
    today: date,
    limit: int,
) -> list[tuple[Any, ...]]:
    """화면 범위 안 단지와 최근 12개월 요약. (id, name, lng, lat, n, median_per_m2, last_deal_date, median_price_krw)

    && 는 "경계 상자가 겹치는가" 연산자로, 단지 위치 GiST 인덱스(idx_complexes_location)를 쓴다.
    """
    envelope = func.ST_MakeEnvelope(*bbox, 4326)
    per_m2 = Trade.price_krw / Trade.area_m2
    stmt = (
        select(
            Complex.id,
            Complex.name,
            func.ST_X(Complex.location),
            func.ST_Y(Complex.location),
            func.count(Trade.id),
            # 중위값: PostgreSQL의 percentile_cont(0.5) (정렬해서 가운데 값)
            func.percentile_cont(0.5).within_group(per_m2),
            func.max(Trade.deal_date),
            # 거래가 중위값: 지도 알약이 범례의 거래가·평당가 선택을 따르게(사용자 피드백 2026-12-01)
            func.percentile_cont(0.5).within_group(Trade.price_krw),
        )
        .join(Trade, Trade.complex_id == Complex.id)
        .where(
            Complex.location.op("&&")(envelope),
            Complex.housing_type == housing_type,
            Trade.canceled.is_(False),
            Trade.deal_date >= _window_start(today, 12),
        )
        .group_by(Complex.id)
        .order_by(func.count(Trade.id).desc(), Complex.id)
        .limit(limit + 1)  # 하나 더 받아 보고 넘치면 "잘렸다"고 알린다
    )
    return [tuple(r) for r in (await session.execute(stmt)).all()]


async def complex_detail(session: AsyncSession, complex_id: int) -> tuple[Any, ...] | None:
    """(Complex, 지역 전체 이름, lng, lat)"""
    stmt = (
        select(Complex, Region.full_name, func.ST_X(Complex.location), func.ST_Y(Complex.location))
        .join(Region, Region.code == Complex.region_code)
        .where(Complex.id == complex_id)
    )
    row = (await session.execute(stmt)).first()
    return tuple(row) if row else None


async def complex_trades(
    session: AsyncSession, complex_id: int, *, limit: int = 2000
) -> list[Trade]:
    """단지의 거래 전체(최신순, 해제 제외). 사용자 요청 2026-11-26으로 30건 → 전체(상한은 안전장치)."""
    stmt = (
        select(Trade)
        .where(Trade.complex_id == complex_id, Trade.canceled.is_(False))
        .order_by(Trade.deal_date.desc(), Trade.id.desc())
        .limit(limit)
    )
    return list((await session.scalars(stmt)).all())


async def complex_summary(
    session: AsyncSession, complex_id: int, *, today: date
) -> tuple[int, float | None]:
    """단지의 최근 12개월 (유효 거래 수, ㎡당 중위가). 마커(complex_markers)와 같은 기준이다."""
    stmt = select(
        func.count(Trade.id),
        func.percentile_cont(0.5).within_group(Trade.price_krw / Trade.area_m2),
    ).where(
        Trade.complex_id == complex_id,
        Trade.canceled.is_(False),
        Trade.deal_date >= _window_start(today, 12),
    )
    n, median = (await session.execute(stmt)).one()
    return int(n), float(median) if median is not None else None


PREV_WITHIN_DAYS = 730  # 오르내림 비교는 2년 안의 앞 거래만(사용자 결정 2026-11-26)


async def previous_same_unit(
    session: AsyncSession, trades: Sequence[Trade]
) -> dict[int, tuple[int, date]]:
    """거래마다 같은 단지·같은 면적(㎡ 반올림)·같은 층의 바로 앞 거래 (가격, 날짜). 없으면 빠진다.

    최근 거래 목록에 오르내림(▲▼)을 붙이려고 쓴다(사용자 요청 2026-11-26). 해제된 거래는 비교에서 뺀다.
    앞 거래가 2년(PREV_WITHIN_DAYS)보다 오래됐으면 비교하지 않는다(6년 전 거래와 비교해 +36.8%처럼 오해를 부르던 문제).
    면적이나 층이 없는 거래(단독·다가구 등)와 단지가 없는 거래는 비교하지 않는다.
    """
    targets = [
        t
        for t in trades
        if t.complex_id is not None and t.area_m2 is not None and t.floor is not None
    ]
    if not targets:
        return {}
    unit = (Trade.complex_id, func.round(Trade.area_m2), Trade.floor)
    order = (Trade.deal_date, Trade.id)
    inner = (
        select(
            Trade.id.label("id"),
            Trade.deal_date.label("deal_date"),
            func.lag(Trade.price_krw).over(partition_by=unit, order_by=order).label("prev_price"),
            func.lag(Trade.deal_date).over(partition_by=unit, order_by=order).label("prev_date"),
        )
        .where(
            Trade.complex_id.in_({t.complex_id for t in targets}),
            Trade.canceled.is_(False),
            Trade.area_m2.is_not(None),
            Trade.floor.is_not(None),
        )
        .subquery()
    )
    stmt = select(inner.c.id, inner.c.prev_price, inner.c.prev_date).where(
        inner.c.id.in_([t.id for t in targets]),
        inner.c.prev_price.is_not(None),
        inner.c.prev_date >= inner.c.deal_date - PREV_WITHIN_DAYS,
    )
    return {tid: (int(p), d) for tid, p, d in (await session.execute(stmt)).all()}
