"""여러 달·여러 시·군·구를 한꺼번에 받는 일괄 수집 (처음 데이터 채우기).

- 이어 받기: 이미 원본(raw_trades)이 있는 (유형, 시·군·구, 월)은 건너뛴다. 중간에 멈춰도 다시 실행하면 이어진다.
- 일일 호출 한도: 공공데이터포털이 한도 초과를 알리면 그 자리에서 멈춘다(다음 날 다시 실행).
- 다른 오류: 그 한 건만 실패로 기록하고 계속한다.
"""

import logging
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.datago import TRADE_APIS, DatagoClient, DatagoError
from app.domain.housing import HousingType
from app.repositories import regions as region_repo
from app.repositories import trades as trade_repo
from app.services.ingest import ingest_month

logger = logging.getLogger(__name__)

# 공공데이터포털이 일일 호출 한도를 넘었을 때 보내는 오류 이름
QUOTA_ERROR = "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR"


@dataclass
class BackfillResult:
    done: int = 0  # 이번에 받은 (유형, 시·군·구, 월) 수
    skipped: int = 0  # 이미 받아 둬서 건너뛴 수
    failed: list[str] = field(default_factory=list)
    trades: int = 0
    unmapped: int = 0
    stopped_by_quota: bool = False


def recent_months(latest_ym: str, count: int) -> list[str]:
    """'202611', 6 → ['202606', ..., '202611'] (오래된 달부터)."""
    year, month = int(latest_ym[:4]), int(latest_ym[4:])
    idx = year * 12 + month - 1
    return [f"{i // 12:04d}{i % 12 + 1:02d}" for i in range(idx - count + 1, idx + 1)]


async def backfill(
    session: AsyncSession,
    client: DatagoClient,
    *,
    months: Sequence[str],
    housing_types: Sequence[HousingType],
    resume: bool = True,
    seen_now: datetime | None = None,
) -> BackfillResult:
    result = BackfillResult()
    sigungus = await region_repo.list_trade_sigungu_codes(session)
    index = await region_repo.load_region_index(session)
    total = len(sigungus) * len(months) * len(housing_types)
    logger.info(
        "일괄 수집 시작: 시군구 %d × 월 %d × 유형 %d = %d건",
        len(sigungus),
        len(months),
        len(housing_types),
        total,
    )

    for ym in months:
        for htype in housing_types:
            api = TRADE_APIS[htype]
            for sgg in sigungus:
                if resume and await trade_repo.has_raw_page(session, api, sgg, ym):
                    result.skipped += 1
                    continue
                try:
                    r = await ingest_month(
                        session, client, htype, sgg, ym, index=index, seen_now=seen_now
                    )
                except DatagoError as e:
                    await session.rollback()
                    if QUOTA_ERROR in str(e):
                        result.stopped_by_quota = True
                        logger.warning(
                            "일일 호출 한도에 걸려 멈춤 (%s %s %s). 내일 다시 실행하면 이어 받는다.",
                            api,
                            sgg,
                            ym,
                        )
                        return result
                    result.failed.append(f"{api} {sgg} {ym}: {e}")
                    logger.warning("수집 실패 %s %s %s: %s", api, sgg, ym, e)
                    continue
                result.done += 1
                result.trades += r.saved
                result.unmapped += r.unmapped
                if (result.done + result.skipped) % 100 == 0:
                    logger.info(
                        "진행 %d/%d (받음 %d, 건너뜀 %d, 실패 %d, 거래 %d)",
                        result.done + result.skipped,
                        total,
                        result.done,
                        result.skipped,
                        len(result.failed),
                        result.trades,
                    )
    return result
