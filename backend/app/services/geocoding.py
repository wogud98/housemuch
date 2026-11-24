"""단지 지번 → 좌표 변환 일괄 작업 (use case). 단지 마커(지도)에 쓴다.

- 거래가 많은 단지부터, 아직 시도하지 않은 단지만 받는다(중간에 멈춰도 다시 실행하면 이어짐).
- 동시에 CONCURRENCY개씩 요청한다. 6만 건을 하나씩 받으면 몇 시간이 걸리기 때문이다.
- 연결 끊김 같은 일시적 네트워크 오류는 잠깐 기다렸다가 최대 RETRIES번 다시 시도한다
  (실측: 400건쯤에서 서버가 연결을 끊는 일이 있었다, 2026-11-19).
- 다시 해도 안 되는 오류(한도 초과, 키 오류 등)가 나면 그 자리에서 멈춘다(다음에 이어 받는다).
"""

import asyncio
import logging
from collections import Counter

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.vworld import VworldClient, VworldError, VworldNetworkError, geocode_address
from app.domain.geocoding import OUTSIDE_TOLERANCE_M, facility_address, parcel_address
from app.repositories import facilities as facilities_repo
from app.repositories import trades as repo

logger = logging.getLogger(__name__)

CONCURRENCY = 2
# 속도 제한: 초당 약 35건으로 보내면 400건쯤에서 브이월드가 한동안 502를 돌려줬다(2026-11-19 실측).
# 요청 시작 간격을 벌려 초당 최대 MAX_PER_SECOND건만 보낸다.
MAX_PER_SECOND = 10
RETRIES = 5
RETRY_WAIT_S = 2.0  # 2·4·8·16·32초(합계 약 1분) 기다리며 다시 시도
BATCH = 200


class RateLimiter:
    """요청 시작 시각 사이에 최소 간격을 둔다(여러 작업이 함께 써도 전체 속도가 지켜진다)."""

    def __init__(self, per_second: float) -> None:
        self._interval = 1.0 / per_second
        self._next = 0.0
        self._lock = asyncio.Lock()

    async def wait(self) -> None:
        async with self._lock:
            now = asyncio.get_running_loop().time()
            delay = self._next - now
            self._next = max(now, self._next) + self._interval
        if delay > 0:
            await asyncio.sleep(delay)


async def geocode_with_retry(
    client: VworldClient, address: str, kind: str = "parcel"
) -> tuple[float, float] | None:
    """일시적 네트워크 오류면 2·4·8초 기다리며 다시 시도한다. 그 밖의 오류는 그대로 올린다."""
    for attempt in range(RETRIES + 1):
        try:
            return await geocode_address(client, address, kind)
        except VworldNetworkError as e:
            if attempt == RETRIES:
                raise
            wait = RETRY_WAIT_S * 2**attempt
            logger.warning("좌표 변환 재시도 %d/%d (%.0f초 뒤): %s", attempt + 1, RETRIES, wait, e)
            await asyncio.sleep(wait)
    return None  # 도달하지 않음(반복문 안에서 return 또는 raise)


async def geocode_complexes(
    session: AsyncSession, client: VworldClient, *, limit: int
) -> Counter[str]:
    counts: Counter[str] = Counter()
    semaphore = asyncio.Semaphore(CONCURRENCY)
    limiter = RateLimiter(MAX_PER_SECOND)

    async def one(address: str | None) -> tuple[float, float] | None:
        if address is None:
            return None
        async with semaphore:
            await limiter.wait()
            return await geocode_with_retry(client, address)

    remaining = limit
    while remaining > 0:
        targets = await repo.complexes_to_geocode(session, min(BATCH, remaining))
        if not targets:
            break
        try:
            points = await asyncio.gather(
                *(one(parcel_address(full, jibun)) for _, full, jibun in targets)
            )
        except VworldError as e:
            counts["stopped"] += 1
            logger.warning("좌표 변환을 멈춤(다음에 이어 받음): %s", e)
            break
        for (cid, _, _), point in zip(targets, points, strict=True):
            counts[await repo.save_complex_location(session, cid, point, OUTSIDE_TOLERANCE_M)] += 1
        await session.commit()  # 묶음마다 저장: 중간에 멈춰도 받은 만큼은 남는다
        remaining -= len(targets)
        logger.info("좌표 변환 진행: %s", dict(counts))
    return counts


async def geocode_facilities(session: AsyncSession, client: VworldClient) -> Counter[str]:
    """좌표가 없는 생활 시설(원자료에 좌표가 빠진 마트 등)을 주소로 변환한다. 수가 적어 차례로 한 건씩."""
    counts: Counter[str] = Counter()
    limiter = RateLimiter(MAX_PER_SECOND)
    for fid, raw in await facilities_repo.without_location(session):
        parsed = facility_address(raw)
        if parsed is None:
            counts["no_address"] += 1
            continue
        kind, address = parsed
        await limiter.wait()
        try:
            point = await geocode_with_retry(client, address, kind)
        except VworldError as e:
            counts["stopped"] += 1
            logger.warning("시설 좌표 변환을 멈춤: %s", e)
            break
        if point is None:
            counts["not_found"] += 1
            continue
        await facilities_repo.set_location(session, fid, point)
        counts["saved"] += 1
    counts["region_assigned"] = await facilities_repo.assign_region_codes(session)
    await session.commit()
    return counts
