"""브이월드(VWorld) 2D데이터 API 클라이언트: 행정구역 경계.

응답 형식은 실제 호출로 확인했다(2026-11-19, ADR-0003).
- 레이어: LT_C_ADSIDO_INFO(시·도, ctprvn_cd 2자리), LT_C_ADSIGG_INFO(시·군·구, sig_cd 5자리),
  LT_C_ADEMD_INFO(읍·면·동, emd_cd 8자리). 2026년 행정구역 개편(전남광주통합특별시 12)이 반영돼 있다.
- 좌표는 crs=EPSG:4326(위도·경도)으로 요청한다. MapLibre와 같은 좌표계라 변환이 필요 없다.

보안: 인증키는 URL 쿼리(key)에 들어간다. 공공데이터포털 클라이언트(datago.py)와 같은 이유로
예외 메시지에 URL을 넣지 않고 원래 예외 연결을 끊는다.
"""

import json
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

import httpx

from app.domain.housing import RegionLevel

URL = "https://api.vworld.kr/req/data"
PAGE_SIZE = 1000  # API가 허용하는 한 페이지 최대 행 수


@dataclass(frozen=True)
class BoundaryLayer:
    name: str  # 브이월드 레이어 이름
    code_field: str  # 코드 속성 이름
    name_field: str  # 이름 속성 이름


LAYERS: dict[RegionLevel, BoundaryLayer] = {
    RegionLevel.SIDO: BoundaryLayer("LT_C_ADSIDO_INFO", "ctprvn_cd", "ctp_kor_nm"),
    RegionLevel.SIGUNGU: BoundaryLayer("LT_C_ADSIGG_INFO", "sig_cd", "sig_kor_nm"),
    RegionLevel.DONG: BoundaryLayer("LT_C_ADEMD_INFO", "emd_cd", "full_nm"),
}


class VworldError(Exception):
    """브이월드 호출 실패. 메시지에 인증키·URL을 넣지 않는다."""


@dataclass(frozen=True)
class FeaturePage:
    features: list[dict[str, Any]]
    total_pages: int
    page: int


def parse_feature_response(text: str, *, page: int = 1) -> FeaturePage:
    try:
        response = json.loads(text)["response"]
    except (ValueError, KeyError, TypeError):
        raise VworldError("브이월드 응답 형식이 예상과 다릅니다") from None
    status = response.get("status")
    if status == "NOT_FOUND":  # 조건에 맞는 도형이 없다(오류가 아니다)
        return FeaturePage(features=[], total_pages=0, page=page)
    if status != "OK":
        error = response.get("error") or {}
        raise VworldError(f"브이월드 오류 {error.get('code', status)}: {error.get('text', '')}")
    features = response["result"]["featureCollection"]["features"]
    total_pages = int(response.get("page", {}).get("total", "1"))
    return FeaturePage(features=features, total_pages=total_pages, page=page)


class VworldClient:
    def __init__(self, api_key: str, http: httpx.AsyncClient, *, domain: str = "http://localhost"):
        self._key = api_key.strip()
        self._http = http
        # 인증키를 발급받을 때 등록한 서비스 URL. 다르면 브이월드가 요청을 거부한다.
        self._domain = domain

    async def fetch_page(self, layer: BoundaryLayer, code_prefix: str, page: int) -> FeaturePage:
        params = {
            "service": "data",
            "request": "GetFeature",
            "data": layer.name,
            "key": self._key,
            "domain": self._domain,
            "format": "json",
            "geometry": "true",
            "attribute": "true",
            "crs": "EPSG:4326",
            "size": str(PAGE_SIZE),
            "page": str(page),
            "attrFilter": f"{layer.code_field}:like:{code_prefix}",
        }
        try:
            response = await self._http.get(URL, params=params, timeout=60)
        except httpx.HTTPError as e:
            raise VworldError(f"{layer.name}: 네트워크 오류 {type(e).__name__}") from None
        try:
            return parse_feature_response(response.text, page=page)
        except VworldError as e:
            raise VworldError(f"{layer.name} HTTP {response.status_code}: {e}") from None

    async def iter_features(
        self, layer: BoundaryLayer, code_prefix: str
    ) -> AsyncIterator[dict[str, Any]]:
        """코드가 code_prefix로 시작하는 모든 도형을 페이지를 넘겨 가며 돌려준다."""
        page = 1
        while True:
            result = await self.fetch_page(layer, code_prefix, page)
            for feature in result.features:
                yield feature
            if page >= result.total_pages:
                return
            page += 1
