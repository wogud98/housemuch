"""유치원알리미 Open API(교육부, e-childschoolinfo.moe.go.kr) — 유치원 기본현황.

시·도 코드(2자리)와 시·군·구 코드(5자리, 구가 있는 시는 구 코드)로 그 지역 유치원 전부를 한 번에 준다(페이지 없음).
실제 응답(2026-11-26): {"status": "SUCCESS", "kinderInfo": [...]} — content-type이 text/html이지만 본문은 JSON.
보안: 인증키가 URL 쿼리에 들어간다. httpx 예외 메시지에는 URL 전체가 들어 있으므로 원래 예외를 끊고
키가 없는 메시지로 바꾼다(datago.py와 같은 이유).
"""

import asyncio
from typing import Any

import httpx

URL = "https://e-childschoolinfo.moe.go.kr/api/notice/basicInfo2.do"
REQUEST_TIMEOUT_S = 30.0


class KindergartenError(RuntimeError):
    """요청 실패(키가 빠진 메시지만 담는다)."""


class KindergartenClient:
    def __init__(self, key: str, http: httpx.AsyncClient) -> None:
        self._key = key
        self._http = http

    async def fetch(self, sigungu_code: str, *, retries: int = 2) -> list[dict[str, Any]]:
        """한 시·군·구의 유치원 목록. 일시 오류는 잠깐 쉬고 다시 시도한다."""
        params = {"key": self._key, "sidoCode": sigungu_code[:2], "sggCode": sigungu_code}
        for attempt in range(retries + 1):
            try:
                r = await self._http.get(URL, params=params, timeout=REQUEST_TIMEOUT_S)
                r.raise_for_status()
                data = r.json()
            except (httpx.HTTPError, ValueError) as e:
                if attempt < retries:
                    await asyncio.sleep(2 * (attempt + 1))
                    continue
                raise KindergartenError(
                    f"유치원알리미 {sigungu_code} 요청 실패: {type(e).__name__}"
                ) from None
            items = data.get("kinderInfo") if isinstance(data, dict) else None
            if not isinstance(items, list):
                raise KindergartenError(
                    f"유치원알리미 {sigungu_code} 응답 형식이 다름: {str(data)[:80]}"
                )
            return [i for i in items if isinstance(i, dict)]
        return []
