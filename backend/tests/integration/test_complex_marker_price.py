"""단지 마커의 거래가 중위값(사용자 피드백 2026-12-01: 지도 알약이 평당가로만 보임 → 범례의 거래가·평당가 선택을 따르게)."""

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from tests.integration.test_complexes_api import BBOX, client, seed

__all__ = ["client"]  # 같은 앱·세션 픽스처를 쓴다


async def test_marker_carries_median_price_excluding_canceled(
    client: AsyncClient, session: AsyncSession
) -> None:
    await seed(session)
    body = (await client.get("/complexes", params={"bbox": BBOX, "type": "apartment"})).json()
    marker = body["items"][0]
    assert marker["median_price_krw"] == 550_000_000  # (5억 + 6억)/2, 해제 거래(90억) 제외
    assert marker["median_per_m2"] == 5_500_000  # 평당가 값도 그대로
