"""OpenStreetMap Overpass API: 지하철·경전철·광역철도 노선(route relation)과 선로 모양.

공개 서버는 자주 혼잡하다(실측 2026-11-19: 406·502·504를 받았다).
- 406: User-Agent가 없으면 거부한다 → 프로젝트 이름만 담은 User-Agent를 보낸다(개인정보 없음).
- 502·504: 혼잡 → 서버를 번갈아 가며 간격을 늘려 다시 시도한다(서버가 안내하는 방식).
데이터 이용 조건: ODbL. 지도에 OpenStreetMap 출처를 표시한다(배경 지도 출처와 같다).
"""

import asyncio
import logging
from typing import Any

import httpx

logger = logging.getLogger(__name__)

SERVERS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
USER_AGENT = "housemuch/0.1 (portfolio map project)"
WAITS_S = (0, 20, 40, 80, 160)

# 한국 안의 지하철·경전철·모노레일 + 수도권 전철·광역철도로 운행하는 일반 철도 노선.
# out geom: 구성 선로(way)의 좌표까지 받는다.
QUERY = """
[out:json][timeout:180];
area["ISO3166-1"="KR"][admin_level=2]->.kr;
(
  relation["route"~"^(subway|light_rail|monorail)$"](area.kr);
  relation["route"="train"]["network"~"전철|광역"](area.kr);
);
out geom;
"""


class OverpassError(Exception):
    pass


async def fetch_rail_routes(http: httpx.AsyncClient) -> list[dict[str, Any]]:
    last: str = ""
    for attempt, wait in enumerate(WAITS_S):
        if wait:
            logger.warning("Overpass 재시도 %d (%d초 뒤): %s", attempt, wait, last)
            await asyncio.sleep(wait)
        server = SERVERS[attempt % len(SERVERS)]
        try:
            response = await http.post(
                server, data={"data": QUERY}, headers={"User-Agent": USER_AGENT}, timeout=240
            )
        except httpx.HTTPError as e:
            last = f"{server} {type(e).__name__}"
            continue
        if response.status_code == 200:
            elements: list[dict[str, Any]] = response.json().get("elements", [])
            return [e for e in elements if e.get("type") == "relation"]
        last = f"{server} HTTP {response.status_code}"
    raise OverpassError(f"Overpass에서 노선을 받지 못했습니다: {last}")
