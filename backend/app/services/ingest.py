"""공공데이터포털에서 받아 저장하기 (use case).

1. sync_regions: 전국 법정동 코드를 regions에 채운다(처음 한 번, 이후 가끔).
2. ingest_month: 한 주택 유형·한 시·군·구·한 달의 실거래를 받아
   원본(raw_trades) → 정제(trades, complexes) 순서로 저장한다.
"""

import logging
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.datago import TRADE_APIS, DatagoClient, TradePage
from app.domain.housing import HousingType, RegionLevel, level_of, validate_region_code
from app.domain.regions import RegionIndex
from app.domain.trade_mapping import TradeRecord, assign_dedup_keys, map_item
from app.repositories import regions as region_repo
from app.repositories import trades as trade_repo

logger = logging.getLogger(__name__)

_LEVEL_ORDER = {RegionLevel.SIDO: 0, RegionLevel.SIGUNGU: 1, RegionLevel.DONG: 2, RegionLevel.RI: 3}


async def sync_regions(session: AsyncSession, client: DatagoClient) -> int:
    """전국 법정동 코드를 받아 저장하고 저장한 행 수를 돌려준다."""
    collected: dict[str, tuple[RegionLevel, str, str, str | None]] = {}
    async for page in client.iter_region_pages():
        for row in page.rows:
            code = str(row.get("region_cd", "")).strip()
            try:
                validate_region_code(code)
            except ValueError:
                continue
            collected[code] = (
                level_of(code),
                str(row.get("locallow_nm") or "").strip(),
                str(row.get("locatadd_nm") or "").strip(),
                str(row.get("locathigh_cd") or "").strip() or None,
            )

    # 부모가 목록에 없으면(폐지된 코드 등) 외래키 오류가 나므로 부모를 비운다.
    ordered = sorted(collected.items(), key=lambda kv: (_LEVEL_ORDER[kv[1][0]], kv[0]))
    rows = [
        (code, lv, name, full, parent if parent in collected and parent != code else None)
        for code, (lv, name, full, parent) in ordered
    ]
    saved = await region_repo.upsert_regions(session, rows)
    await session.commit()
    logger.info("regions 저장: %d행", saved)
    return saved


@dataclass
class IngestResult:
    pages: int = 0
    items: int = 0
    saved: int = 0
    unmapped: int = 0  # 법정동 코드를 찾지 못한 항목 수
    unmapped_names: set[str] = field(default_factory=set)


async def ingest_month(
    session: AsyncSession,
    client: DatagoClient,
    housing_type: HousingType,
    sigungu_code: str,
    deal_ym: str,
    *,
    index: RegionIndex | None = None,
    seen_now: datetime | None = None,
) -> IngestResult:
    """한 유형·한 시·군·구·한 달을 받아 그 달의 거래를 통째로 교체한다.

    거래마다 상태를 갱신하지 않고 통째로 교체하는 이유: API는 해제된 신고와 다시 한 신고를 둘 다 주고,
    거래 고유번호가 없어서 "같은 거래"를 확실히 가려낼 수 없다. 최신 응답 전체를 그대로 저장하는 쪽이
    가장 정확하다(ADR-0002). 지우기와 넣기는 한 트랜잭션이라, 중간에 실패하면 이전 상태가 그대로 남는다.
    seen_now: 매일 재수집이면 지금 시각 → 처음 보는 거래의 "처음 본 때"(즐겨찾기 NEW). 과거 일괄 수집은 None.
    """
    pages = [p async for p in client.iter_trade_pages(housing_type, sigungu_code, deal_ym)]
    return await store_month(
        session, housing_type, sigungu_code, deal_ym, pages, index=index, seen_now=seen_now
    )


async def store_month(
    session: AsyncSession,
    housing_type: HousingType,
    sigungu_code: str,
    deal_ym: str,
    pages: Sequence[TradePage],
    *,
    index: RegionIndex | None = None,
    seen_now: datetime | None = None,
) -> IngestResult:
    """받은 응답 페이지(원본)를 저장하고 정제해 그 달의 거래를 통째로 교체한다.
    API로 받은 페이지(ingest_month)와 다른 DB에서 옮겨 온 원본 페이지(services/history_transfer)가 같은 길로 저장된다."""
    # 일괄 수집에서는 index를 한 번 만들어 넘겨받는다(매번 2만 행을 다시 읽지 않도록).
    index = index or await region_repo.load_region_index(session)
    if len(index) == 0:
        raise RuntimeError("regions가 비어 있습니다. 먼저 sync_regions를 실행하세요.")

    result = IngestResult()
    api = TRADE_APIS[housing_type]
    records: list[TradeRecord] = []
    raw_ids: list[int] = []
    for page in pages:
        result.pages += 1
        result.items += len(page.items)
        raw_ids.append(
            await trade_repo.save_raw_page(
                session,
                source_api=api,
                sigungu_code=sigungu_code,
                deal_ym=deal_ym,
                page=page.page,
                payload={"totalCount": page.total_count, "items": page.items},
            )
        )
        for item in page.items:
            umd = item.get("umdNm", "")
            code = index.resolve(item.get("sggCd", sigungu_code), umd)
            if code is None:
                result.unmapped += 1
                result.unmapped_names.add(umd.strip())
                continue
            records.append(map_item(item, housing_type, code))

    records = assign_dedup_keys(records)
    # 통째로 교체하더라도 "처음 본 때"는 이어 준다(지우기 전에 읽어 둠)
    first_seen = await trade_repo.first_seen_map(session, housing_type, sigungu_code, deal_ym)
    await trade_repo.delete_month(session, housing_type, sigungu_code, deal_ym)
    complex_ids = await trade_repo.upsert_complexes(session, records)
    # raw_trade_id는 그 달의 첫 페이지를 가리킨다(원본은 페이지 단위로 남아 있다).
    result.saved = await trade_repo.upsert_trades(
        session, records, raw_trade_id=raw_ids[0], complex_ids=complex_ids,
        first_seen=first_seen, seen_now=seen_now,
    ) if raw_ids else 0  # fmt: skip
    await session.commit()

    if result.unmapped:
        logger.warning(
            "법정동 코드를 찾지 못한 거래 %d건 (%s %s %s): %s",
            result.unmapped, api, sigungu_code, deal_ym, sorted(result.unmapped_names),
        )  # fmt: skip
    logger.info(
        "수집 %s %s %s: 페이지 %d, 항목 %d, 저장 %d",
        api, sigungu_code, deal_ym, result.pages, result.items, result.saved,
    )  # fmt: skip
    return result
