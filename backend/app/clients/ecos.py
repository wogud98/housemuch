"""한국은행 경제통계시스템(ECOS) 오픈API 클라이언트: 대출 계산기 기본 금리.

응답 형식은 실제 호출로 확인했다(2026-11-23).
- 121Y006 「예금은행 대출금리(신규취급액 기준)」, 항목 BECBLA0302 주택담보대출, 월(M), 단위 연%.
  2026-11-23 기준 최신 2026년 9월 4.88%.
- 참고: 121Y010 고정·변동금리 비중(신규취급액)에서 주택담보대출 변동 65.8%(2026-09) → 기본 상품을 변동으로 둔 근거.

보안: 인증키가 URL 경로에 들어간다. 예외 메시지에 URL을 넣지 않고 원래 예외 연결을 끊는다(datago.py와 같은 이유).
"""

from dataclasses import dataclass

import httpx

BASE = "https://ecos.bok.or.kr/api/StatisticSearch"
MORTGAGE_RATE = ("121Y006", "BECBLA0302")


class EcosError(RuntimeError):
    pass


@dataclass(frozen=True)
class MonthlyValue:
    ym: str  # YYYYMM
    value: float


async def latest_monthly(
    http: httpx.AsyncClient, key: str, stat: str, item: str, start_ym: str, end_ym: str
) -> MonthlyValue:
    """기간 안에서 가장 최근 달 값."""
    url = f"{BASE}/{key}/json/kr/1/100/{stat}/M/{start_ym}/{end_ym}/{item}"
    try:
        res = await http.get(url, timeout=10)
        res.raise_for_status()
        data = res.json()
    except (httpx.HTTPError, ValueError):
        raise EcosError("ECOS 호출 실패") from None  # URL(키)이 예외에 남지 않게
    rows = data.get("StatisticSearch", {}).get("row") or []
    values = [
        MonthlyValue(str(r["TIME"]), float(r["DATA_VALUE"]))
        for r in rows
        if r.get("DATA_VALUE") not in (None, "")
    ]
    if not values:
        raise EcosError(f"ECOS 값 없음: {data.get('RESULT', {}).get('CODE', '')}")
    return max(values, key=lambda v: v.ym)
