"""공공데이터포털(data.go.kr) 클라이언트: 국토교통부 실거래가 + 행정안전부 법정동코드 + 생활 시설(JSON 목록형 API).

응답 형식은 실제 호출로 확인했다(2026-11-18, ADR-0002, tests/fixtures/datago/).

보안 주의
- 인증키는 URL 쿼리(serviceKey)에 들어간다. httpx 예외 메시지에는 URL 전체가 들어 있으므로,
  예외를 그대로 다시 던지거나 로그에 남기면 키가 새어 나간다. 그래서 DatagoError로 바꿀 때
  메시지에 URL을 넣지 않고, 원래 예외 연결도 끊는다(`from None`).
- XML은 defusedxml로 파싱한다(외부 엔티티·엔티티 폭탄 같은 XML 공격 방지).
"""

import asyncio
import json
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any
from urllib.parse import unquote

import httpx
from defusedxml import ElementTree

from app.domain.housing import HousingType

BASE_URL = "https://apis.data.go.kr"

# 주택 유형 → 실거래가 API 이름. 아파트는 "상세 자료"(AptTradeDev)가 아닌 일반 자료를 쓴다.
TRADE_APIS: dict[HousingType, str] = {
    HousingType.APARTMENT: "RTMSDataSvcAptTrade",
    HousingType.OFFICETEL: "RTMSDataSvcOffiTrade",
    # 연립·다세대는 2026년에 주소가 RTMSDataSvcRHTrade2로 바뀌었다(이전 주소는 403).
    HousingType.ROW_HOUSE: "RTMSDataSvcRHTrade2",
    HousingType.DETACHED: "RTMSDataSvcSHTrade",
}
REGION_API_PATH = "/1741000/StanReginCd/getStanReginCdList"

# 한 번에 받을 행 수. 호출 횟수(일일 한도)를 줄이려고 크게 잡는다.
DEFAULT_ROWS = 1000


class DatagoError(Exception):
    """공공데이터포털 호출 실패. 메시지에 인증키·URL을 넣지 않는다."""


@dataclass(frozen=True)
class TradePage:
    items: list[dict[str, str]]
    total_count: int
    page: int


@dataclass(frozen=True)
class RegionPage:
    rows: list[dict[str, Any]]
    total_count: int
    page: int


def parse_trade_response(text: str, *, page: int = 1) -> TradePage:
    """실거래가 XML 응답 → TradePage. 오류 응답이면 DatagoError."""
    try:
        root = ElementTree.fromstring(text)
    except ElementTree.ParseError as e:
        raise DatagoError(f"XML 응답을 읽을 수 없습니다: {e}") from None

    # 승인되지 않은 키 등 게이트웨이 오류는 <OpenAPI_ServiceResponse><cmmMsgHeader>로 온다.
    err = root.findtext("cmmMsgHeader/errMsg")
    if err:
        code = root.findtext("cmmMsgHeader/returnReasonCode") or "?"
        raise DatagoError(f"게이트웨이 오류 {err} (코드 {code})")

    result_code = (root.findtext("header/resultCode") or "").strip()
    if result_code != "000":
        msg = root.findtext("header/resultMsg") or ""
        raise DatagoError(f"API 오류 resultCode={result_code} {msg}")

    items = [
        {child.tag: (child.text or "") for child in item}
        for item in root.iterfind("body/items/item")
    ]
    total = int(root.findtext("body/totalCount") or "0")
    return TradePage(items=items, total_count=total, page=page)


def parse_region_response(text: str, *, page: int = 1) -> RegionPage:
    """법정동코드 JSON 응답 → RegionPage. (Content-Type은 text/html로 오지만 본문은 JSON이다)"""
    try:
        data = json.loads(text)
        head, body = data["StanReginCd"][0]["head"], data["StanReginCd"][1]
    except (ValueError, KeyError, IndexError, TypeError):
        raise DatagoError("법정동코드 응답 형식이 예상과 다릅니다") from None
    result: dict[str, Any] = next((h["RESULT"] for h in head if "RESULT" in h), {})
    if result.get("resultCode") != "INFO-0":
        raise DatagoError(
            f"법정동코드 API 오류 {result.get('resultCode')} {result.get('resultMsg')}"
        )
    total = next((h["totalCount"] for h in head if "totalCount" in h), 0)
    return RegionPage(rows=list(body.get("row", [])), total_count=int(total), page=page)


@dataclass(frozen=True)
class JsonPage:
    items: list[dict[str, Any]]
    total_count: int
    page: int


_OK_CODES = {"0", "00", "000", "INFO-000"}


def _first(d: dict[str, Any], *keys: str) -> Any:
    for k in keys:
        if k in d:
            return d[k]
    return None


def parse_json_items(text: str, *, page: int) -> JsonPage:
    """JSON 목록형 API 응답 → 항목 목록.

    기관마다 겉모양이 조금씩 다르다(실제 응답 2026-11-19):
    - {"response": {"header": {...}, "body": {"items": {"item": [...]}, "totalCount": n}}}
    - {"header": {...}, "body": {"items": [...], "totalCount": n}}
    - 결과가 1건이면 item이 목록이 아니라 객체 하나로 온다.
    오류는 header.resultCode가 정상 코드가 아니거나, 키 오류 형식(OpenAPI_ServiceResponse)이다.
    """
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        raise DatagoError("JSON이 아닌 응답") from None
    if not isinstance(data, dict):
        raise DatagoError("예상하지 못한 응답 형식")
    if "OpenAPI_ServiceResponse" in data:
        header = data["OpenAPI_ServiceResponse"].get("cmmMsgHeader", {})
        raise DatagoError(str(header.get("errMsg") or "서비스 오류"))
    root = data.get("response", data)
    header = root.get("header") or {}
    code = str(_first(header, "resultCode", "RESULT_CODE") or "00")
    if code == "03":  # NODATA: 조건에 맞는 자료가 없음(body가 null로 온다)
        return JsonPage(items=[], total_count=0, page=page)
    if code not in _OK_CODES:
        raise DatagoError(f"resultCode {code}: {header.get('resultMsg', '')}")
    body = root.get("body") or {}
    items: Any = body.get("items") or []
    if isinstance(items, dict):
        items = items.get("item") or []
    if isinstance(items, dict):
        items = [items]
    total = _first(body, "totalCount", "total_count") or 0
    return JsonPage(
        items=[i for i in items if isinstance(i, dict)], total_count=int(total), page=page
    )


class DatagoClient:
    def __init__(self, service_key: str, http: httpx.AsyncClient, *, rows: int = DEFAULT_ROWS):
        # Encoding 키든 Decoding 키든 Decoding 형태로 맞춘다. httpx가 보낼 때 한 번만 인코딩한다.
        self._key = unquote(service_key.strip())
        self._http = http
        self._rows = rows

    async def _get(self, path: str, params: dict[str, str], what: str) -> httpx.Response:
        try:
            response = await self._http.get(
                BASE_URL + path, params={"serviceKey": self._key, **params}, timeout=30
            )
        except httpx.HTTPError as e:
            # e를 메시지에 넣지 않는다: 예외 문자열에 키가 든 URL이 있다.
            raise DatagoError(f"{what}: 네트워크 오류 {type(e).__name__}") from None
        return response

    async def fetch_trade_page(
        self, housing_type: HousingType, sigungu_code: str, deal_ym: str, page: int
    ) -> TradePage:
        api = TRADE_APIS[housing_type]
        params = {
            "LAWD_CD": sigungu_code,
            "DEAL_YMD": deal_ym,
            "pageNo": str(page),
            "numOfRows": str(self._rows),
        }
        response = await self._get(f"/1613000/{api}/get{api}", params, api)
        # 403(승인 안 됨)도 본문에 이유가 XML로 오므로 상태 코드와 상관없이 본문을 먼저 해석한다.
        try:
            return parse_trade_response(response.text, page=page)
        except DatagoError as e:
            raise DatagoError(f"{api} HTTP {response.status_code}: {e}") from None

    async def iter_trade_pages(
        self, housing_type: HousingType, sigungu_code: str, deal_ym: str
    ) -> AsyncIterator[TradePage]:
        """한 시·군·구, 한 달의 모든 페이지를 차례로 돌려준다."""
        page = 1
        while True:
            result = await self.fetch_trade_page(housing_type, sigungu_code, deal_ym, page)
            yield result
            if not result.items or page * self._rows >= result.total_count:
                return
            page += 1

    async def iter_region_pages(self) -> AsyncIterator[RegionPage]:
        """전국 법정동 코드 전체를 페이지 단위로 돌려준다."""
        page = 1
        while True:
            params = {"type": "json", "pageNo": str(page), "numOfRows": str(self._rows)}
            response = await self._get(REGION_API_PATH, params, "StanReginCd")
            try:
                result = parse_region_response(response.text, page=page)
            except DatagoError as e:
                raise DatagoError(f"StanReginCd HTTP {response.status_code}: {e}") from None
            yield result
            if not result.rows or page * self._rows >= result.total_count:
                return
            page += 1

    async def iter_json_pages(
        self,
        url: str,
        params: dict[str, str],
        what: str,
        *,
        rows: int = 100,
        request_timeout: float = 60,
        retries: int = 2,
    ) -> AsyncIterator[JsonPage]:
        """JSON 목록형 API(생활 시설 등)의 전체 페이지를 차례로 돌려준다. url은 전체 주소.

        네트워크 오류·빈 응답은 잠깐 쉬고 다시 시도한다(병원정보서비스는 한 번에 최대 약 50초 걸리고,
        가끔 본문 없이 실패한다 — 2026-11-19 실측).
        """
        page = 1
        while True:
            query = {"serviceKey": self._key, **params, "pageNo": str(page), "numOfRows": str(rows)}
            result: JsonPage | None = None
            last = ""
            for attempt in range(retries + 1):
                if attempt:
                    await asyncio.sleep(5 * attempt)
                try:
                    response = await self._http.get(url, params=query, timeout=request_timeout)
                except httpx.HTTPError as e:
                    last = (
                        f"네트워크 오류 {type(e).__name__}"  # e를 넣지 않는다: 키가 든 URL이 있다
                    )
                    continue
                if not response.text.strip():
                    last = f"HTTP {response.status_code} 빈 응답"
                    continue
                try:
                    result = parse_json_items(response.text, page=page)
                except DatagoError as e:
                    raise DatagoError(f"{what} HTTP {response.status_code}: {e}") from None
                break
            if result is None:
                raise DatagoError(f"{what}: {last}")
            if not result.items and (page - 1) * rows < result.total_count:
                # 전체 건수보다 덜 받았는데 빈 페이지: 일시 오류로 본다. 조용히 끝내면 수집 쪽이
                # "이번에 없던 시설"을 지울 수 있다(검증 에이전트 지적, 2026-11-19)
                raise DatagoError(
                    f"{what}: {page}쪽이 비어 있음(전체 {result.total_count}건 중 {(page - 1) * rows}건까지 받음)"
                )
            yield result
            if not result.items or page * rows >= result.total_count:
                return
            page += 1
