"""매일 최근 몇 달을 다시 받아 시세를 최신으로 유지하기 (use case).

왜 다시 받나: 실거래는 계약 후 30일 안에 신고되고, 해제(취소)는 그 뒤에도 생긴다.
그래서 지난 몇 달의 데이터는 날마다 조금씩 바뀐다. 최근 3개월을 통째로 다시 받으면(월 단위 교체,
ADR-0002) 늦은 신고와 해제가 반영된다.

호출 수: 시·군·구 약 256 × 유형 4 × 3개월 ≈ 3,100회/일.
"""

import logging
from dataclasses import dataclass, field
from datetime import UTC, date, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.datago import DatagoClient
from app.domain.housing import HousingType
from app.domain.price_stats import current_ym
from app.services.backfill import BackfillResult, backfill, recent_months
from app.services.price_stats import recompute_price_stats

logger = logging.getLogger(__name__)

REFRESH_MONTHS = 3


@dataclass
class RefreshResult:
    months: list[str]
    ingest: BackfillResult
    stats_rows: dict[str, int] = field(default_factory=dict)


async def refresh_recent(
    session: AsyncSession, client: DatagoClient, *, today: date, months: int = REFRESH_MONTHS
) -> RefreshResult:
    target = recent_months(current_ym(today), months)
    # resume=False: 이미 받은 달도 다시 받는다(바뀐 내용을 반영하는 것이 목적이다).
    # seen_now: 처음 보는 거래에 "처음 본 때"를 남긴다(즐겨찾기 NEW). 과거 일괄 수집은 남기지 않는다
    ingest = await backfill(
        session,
        client,
        months=target,
        housing_types=list(HousingType),
        resume=False,
        seen_now=datetime.now(UTC),
    )
    result = RefreshResult(months=target, ingest=ingest)
    # 한도에 걸려 일부만 받았어도, 받은 만큼은 시세에 반영한다(받지 못한 곳은 어제 값이 남아 있다).
    for ym in target:
        result.stats_rows[ym] = await recompute_price_stats(session, ym)
    logger.info(
        "매일 재수집 %s: 받음 %d, 실패 %d, 한도로 멈춤 %s, 시세 %s",
        target, ingest.done, len(ingest.failed), ingest.stopped_by_quota, result.stats_rows,
    )  # fmt: skip
    return result
