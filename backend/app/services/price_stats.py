"""시세 다시 계산하기 (use case).

repositories로 거래를 읽고 → domain 규칙으로 집계하고 → repositories로 저장한다.
"""

import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.price_stats import summarize_all_levels
from app.repositories import price_stats as repo

logger = logging.getLogger(__name__)


async def recompute_price_stats(session: AsyncSession, base_ym: str) -> int:
    """기준 월의 시세를 전국에 대해 다시 계산해 저장하고, 저장한 행 수를 돌려준다.

    시·도 하나씩 읽고 집계하고 저장한다. 전국 1년치 거래를 한 번에 메모리에 올리지 않기 위해서다.
    시·도 단위 집계에는 그 시·도의 거래만 필요하므로 나눠 처리해도 결과가 같다.
    """
    total = 0
    for prefix in await repo.list_sido_prefixes(session, base_ym):
        trades = await repo.fetch_trades_for_stats(session, base_ym, prefix)
        stats = summarize_all_levels(trades, base_ym=base_ym)
        total += await repo.upsert_price_stats(session, stats)
        await session.commit()  # 시·도마다 커밋: 중간에 실패해도 끝난 시·도는 남는다
        logger.info("price_stats 저장: sido=%s trades=%d stats=%d", prefix, len(trades), len(stats))
    return total
