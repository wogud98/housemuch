"""과거 실거래를 다른 DB(운영)로 옮기기(사용자 요청 2026-11-28).

로컬에서 받은 공공데이터 원본 응답 페이지(raw_trades)와 단지 좌표를 파일(JSON 줄, gzip)로 내보내고,
받는 쪽은 매일 수집과 같은 코드(services/ingest.store_month)로 정제해 넣는다. 처리 경로가 하나라 결과가 같다.
- 거래 행을 그대로 옮기지 않는다: 단지 번호가 DB마다 달라(운영 즐겨찾기가 단지 번호를 가리킴) 이름·지번으로 다시 맞춘다.
- 받는 쪽에 이미 원본 페이지가 있는 달은 건너뛴다(일괄 수집 이어 받기와 같은 규칙). 다시 돌려도 안전하다.
- 과거 거래라 '처음 본 때'는 남기지 않는다(즐겨찾기 NEW 아님).
- 단지 좌표·좌표 찾기 상태는 받는 쪽에 좌표가 없는 단지만 채운다(받는 쪽에서 다시 찾지 않게).
"""

import gzip
import json
import logging
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.datago import TRADE_APIS, TradePage
from app.domain.housing import HousingType
from app.models import Complex, RawTrade
from app.repositories import regions as region_repo
from app.repositories import trades as trade_repo
from app.services.ingest import store_month

logger = logging.getLogger(__name__)
HOUSING_BY_API = {api: h for h, api in TRADE_APIS.items()}


@dataclass
class ExportResult:
    pages: int = 0
    complexes: int = 0


@dataclass
class ImportResult:
    months_done: int = 0  # 넣은 (유형·시군구·달) 묶음
    months_skipped: int = 0  # 이미 있어 건너뛴 묶음
    trades: int = 0
    complexes_located: int = 0
    deal_yms: set[str] = field(
        default_factory=set
    )  # 파일에 든 계약 연월(넣은 달·건너뛴 달 모두, 시세 다시 계산용)


async def export_history(
    session: AsyncSession, out: Path, *, from_ym: str, to_ym: str
) -> ExportResult:
    """[from_ym, to_ym] 원본 페이지(묶음 순서대로) + 좌표가 있거나 찾아본 단지를 파일로."""
    result = ExportResult()
    with gzip.open(out, "wt", encoding="utf-8") as f:
        pages = await session.stream(
            select(
                RawTrade.source_api,
                RawTrade.sigungu_code,
                RawTrade.deal_ym,
                RawTrade.page,
                RawTrade.payload,
            )
            .where(RawTrade.deal_ym.between(from_ym, to_ym))
            .order_by(RawTrade.source_api, RawTrade.sigungu_code, RawTrade.deal_ym, RawTrade.page)
            .execution_options(yield_per=500)
        )
        async for api, sgg, ym, page, payload in pages:
            f.write(
                _line(
                    {
                        "kind": "page",
                        "api": api,
                        "sgg": sgg,
                        "ym": ym,
                        "page": page,
                        "payload": payload,
                    }
                )
            )
            result.pages += 1
        located = await session.stream(
            select(
                Complex.housing_type,
                Complex.region_code,
                Complex.name,
                Complex.jibun,
                func.ST_X(Complex.location),
                func.ST_Y(Complex.location),
                Complex.geocode_status,
                Complex.geocoded_at,
            )
            .where((Complex.location.is_not(None)) | (Complex.geocode_status.is_not(None)))
            .execution_options(yield_per=2000)
        )
        async for h, rc, name, jibun, lon, lat, status, at in located:
            f.write(
                _line(
                    {
                        "kind": "complex",
                        "type": str(h),
                        "region": rc,
                        "name": name,
                        "jibun": jibun,
                        "lon": lon,
                        "lat": lat,
                        "status": status,
                        "at": at.isoformat() if at else None,
                    }
                )
            )
            result.complexes += 1
    return result


def _line(obj: dict[str, Any]) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"


def _read(path: Path) -> Iterator[dict[str, Any]]:
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield json.loads(line)


async def import_history(session: AsyncSession, path: Path) -> ImportResult:
    """파일의 원본 페이지를 묶음(유형·시군구·달)마다 매일 수집과 같은 길로 저장하고, 단지 좌표를 채운다.
    묶음마다 커밋한다(중간에 멈춰도 다시 돌리면 이어서)."""
    result = ImportResult()
    index = await region_repo.load_region_index(session)
    group: tuple[str, str, str] | None = None
    pages: list[TradePage] = []

    async def flush() -> None:
        if group is None:
            return
        api, sgg, ym = group
        # 건너뛴 달도 센다: 중간에 멈췄다 다시 돌려도 시세 재계산 범위가 처음부터(파일의 첫 달부터)
        result.deal_yms.add(ym)
        if await trade_repo.has_raw_page(session, api, sgg, ym):
            result.months_skipped += 1
            return
        r = await store_month(session, HOUSING_BY_API[api], sgg, ym, pages, index=index)
        result.months_done += 1
        if result.months_done % 500 == 0:  # 운영에서 오래 돌므로 진행을 남긴다
            logger.info("옮기기: 넣음 %d, 건너뜀 %d", result.months_done, result.months_skipped)
        result.trades += r.saved

    complexes: list[
        dict[str, Any]
    ] = []  # 1,000줄씩 채운다(7만여 줄을 한꺼번에 들고 있지 않게, 운영 컨테이너 260MB)
    for row in _read(path):
        if row["kind"] == "page":
            key = (row["api"], row["sgg"], row["ym"])
            if key != group:
                await flush()
                group, pages = key, []
            p = row["payload"]
            pages.append(TradePage(items=p["items"], total_count=p["totalCount"], page=row["page"]))
        elif row["kind"] == "complex":
            if group is not None:  # 원본 페이지가 끝났다(파일은 페이지 → 단지 순서)
                await flush()
                group = None
                logger.info(
                    "옮기기 끝: 넣음 %d, 건너뜀 %d, 거래 %d",
                    result.months_done,
                    result.months_skipped,
                    result.trades,
                )
            complexes.append(row)
            if len(complexes) >= 1_000:
                result.complexes_located += await _fill_locations(session, complexes)
                complexes = []
    await flush()
    result.complexes_located += await _fill_locations(session, complexes)
    return result


async def _fill_locations(session: AsyncSession, rows: list[dict[str, Any]]) -> int:
    """받는 쪽에 좌표·상태가 없는 단지만 채운다(이미 찾은 값은 덮어쓰지 않음)."""
    n = 0
    for r in rows:
        point = (
            func.ST_SetSRID(func.ST_MakePoint(r["lon"], r["lat"]), 4326)
            if r["lon"] is not None and r["lat"] is not None
            else None
        )
        res = await session.execute(
            update(Complex)
            .where(
                Complex.housing_type == HousingType(r["type"]),
                Complex.region_code == r["region"],
                Complex.name == r["name"],
                Complex.jibun == r["jibun"],
                Complex.location.is_(None),
                Complex.geocode_status.is_(None),
            )
            .values(
                location=point,
                geocode_status=r["status"],
                geocoded_at=datetime.fromisoformat(r["at"]) if r["at"] else None,
            )
        )
        n += int(res.rowcount or 0)  # type: ignore[attr-defined]
    await session.commit()
    return n
