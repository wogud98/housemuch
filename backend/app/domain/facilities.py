"""생활 시설(학교·유치원·병원·약국·마트·공원) 분류 규칙 (T-010, 유치원·약국·공원 2026-11-26).

지도 칩 3개(학교·병원·마트)가 그대로 kind가 된다. category는 칩 안의 세부 종류다.
범위(2026-11-19 사용자 결정): 초·중·고 학교, 병원급 이상 병원, 대형마트·백화점·전통시장.
의원·약국·동네 슈퍼 등은 아이콘이 넘쳐서 넣지 않는다(docs/backlog.md).
"""

from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from typing import Any


class FacilityKind(StrEnum):
    SCHOOL = "school"  # 학교
    HOSPITAL = "hospital"  # 병원
    STORE = "store"  # 마트(대형마트·백화점·쇼핑몰·전통시장)
    KINDERGARTEN = "kindergarten"  # 유치원(국공립·사립)
    PHARMACY = "pharmacy"  # 약국
    PARK = "park"  # 공원(근린·역사·문화·수변·체육 등, 어린이공원·소공원 제외)


class FacilitySource(StrEnum):
    """데이터 출처. (source, source_id)가 시설 하나를 가리킨다."""

    SCHOOL_STD = "school_std"  # 전국초중등학교위치표준데이터(한국교육시설안전원)
    HIRA = "hira"  # 건강보험심사평가원 병원정보서비스
    LARGE_STORE = "large_store"  # 행정안전부 생활_대규모점포 조회서비스
    MARKET_STD = "market_std"  # 전국전통시장표준데이터(소상공인시장진흥공단)
    KINDERGARTEN = "kindergarten"  # 유치원알리미 기본현황(교육부)
    HIRA_PHARMACY = "hira_pharmacy"  # 건강보험심사평가원 약국정보서비스
    PARK_STD = "park_std"  # 전국도시공원정보표준데이터


# 대한민국 범위(대략). 이 밖의 좌표는 잘못된 값으로 보고 버린다(0,0 같은 빈 값 포함).
_KOREA_LNG = (124.0, 132.0)
_KOREA_LAT = (33.0, 39.0)


@dataclass(frozen=True)
class FacilityRecord:
    """출처 응답 한 건을 우리 형식으로 바꾼 것. 좌표가 없으면 lng·lat이 None(주소로 좌표 찾기 대상).

    lng·lat은 srid 좌표계의 x·y다. 4326(WGS84)이 아니면 저장할 때 DB(PostGIS)가 WGS84로 바꾼다.
    """

    kind: FacilityKind
    category: str
    name: str
    address: str | None
    lng: float | None
    lat: float | None
    source: FacilitySource
    source_id: str
    source_date: date | None
    srid: int = 4326


def _text(item: dict[str, Any], key: str) -> str:
    value = item.get(key)
    return str(value).strip() if value is not None else ""


def parse_point(lng_raw: Any, lat_raw: Any) -> tuple[float, float] | None:
    """문자열·숫자 좌표 → (경도, 위도). 비었거나 한국 밖이면 None."""
    try:
        lng, lat = float(lng_raw), float(lat_raw)
    except (TypeError, ValueError):
        return None
    if _KOREA_LNG[0] <= lng <= _KOREA_LNG[1] and _KOREA_LAT[0] <= lat <= _KOREA_LAT[1]:
        return lng, lat
    return None


def parse_date(raw: str) -> date | None:
    """'2026-10-01' 또는 '20261001' → date. 형식이 다르면 None."""
    digits = raw.replace("-", "").strip()[:8]
    if len(digits) != 8 or not digits.isdigit():
        return None
    try:
        return date(int(digits[:4]), int(digits[4:6]), int(digits[6:8]))
    except ValueError:
        return None


# 학교: 초·중·고만(특수학교·각종학교 등은 범위 밖). 운영 중인 학교만.
SCHOOL_CATEGORIES = ("초등학교", "중학교", "고등학교")


def parse_school(item: dict[str, Any]) -> FacilityRecord | None:
    """전국초중등학교위치표준데이터 한 건 → FacilityRecord. 범위 밖이면 None.

    실제 응답(2026-11-19): schoolId, schoolNm, schoolSe(초등학교 등), operSttus(운영),
    rdnmadr(도로명)·lnmadr(지번), latitude·longitude(문자열, WGS84), referenceDate.
    """
    category = _text(item, "schoolSe")
    if category not in SCHOOL_CATEGORIES or _text(item, "operSttus") != "운영":
        return None
    source_id, name = _text(item, "schoolId"), _text(item, "schoolNm")
    if not source_id or not name:
        return None
    point = parse_point(item.get("longitude"), item.get("latitude"))
    return FacilityRecord(
        kind=FacilityKind.SCHOOL,
        category=category,
        name=name,
        address=_text(item, "rdnmadr") or _text(item, "lnmadr") or None,
        lng=point[0] if point else None,
        lat=point[1] if point else None,
        source=FacilitySource.SCHOOL_STD,
        source_id=source_id,
        source_date=parse_date(_text(item, "referenceDate")),
    )


# 병원: 건강보험심사평가원 종별코드(clCd). 병원급 이상만(의원·치과·한의원·약국 제외, 사용자 결정 2026-11-19).
# 실제 건수(2026-11-19): 상급종합 47, 종합병원 338, 병원 1,432. 요청 때 clCd로 걸러 받는다.
HOSPITAL_CATEGORIES = {"01": "상급종합병원", "11": "종합병원", "21": "병원"}


def parse_hospital(item: dict[str, Any]) -> FacilityRecord | None:
    """병원정보서비스 getHospBasisList 한 건 → FacilityRecord.

    실제 응답(2026-11-19): ykiho(고유 ID), yadmNm, clCd(문자열 또는 숫자), addr, XPos·YPos(WGS84,
    숫자 또는 문자열로 섞여 옴), estbDd. 영업 상태 필드는 없다(목록에 폐업 병원은 없는 것으로 보임).
    """
    code = _text(item, "clCd").zfill(2)
    category = HOSPITAL_CATEGORIES.get(code)
    source_id, name = _text(item, "ykiho"), _text(item, "yadmNm")
    if category is None or not source_id or not name:
        return None
    point = parse_point(item.get("XPos"), item.get("YPos"))
    return FacilityRecord(
        kind=FacilityKind.HOSPITAL,
        category=category,
        name=name,
        address=_text(item, "addr") or None,
        lng=point[0] if point else None,
        lat=point[1] if point else None,
        source=FacilitySource.HIRA,
        source_id=source_id,
        source_date=None,
    )


# 마트: 대규모점포 업태(BZSTAT_SE_NM) 중 생활 시설로 볼 것만. 영업 중(SALS_STTS_CD=01)은 요청 때 거른다.
# 대규모/준대규모 구분(STOR_SE_NM)은 빈 값인 옛 자료가 많아(약 1,100건) 업태로 고른다.
# 준대규모점포(기업형 슈퍼마켓)·전문점·구분없음은 너무 많거나 성격이 달라 제외.
STORE_CATEGORIES = ("대형마트", "백화점", "쇼핑센터", "복합쇼핑몰")
# 대규모점포 좌표계: EPSG:5174(Bessel 중부원점 TM). 2026-11-19 OpenStreetMap 백화점 7곳과 비교해
# PostGIS 기본 5174 변환이 중앙값 32m로 맞았다(측지 기준 보정을 빼면 387m 어긋남).
STORE_SRID = 5174
# TM 좌표 범위(m). 백령도(서쪽)·마라도(남쪽)는 원점 기준 음수가 될 수 있다.
_TM_X = (-100_000.0, 700_000.0)
_TM_Y = (-100_000.0, 800_000.0)


def _is_tm(x: float, y: float) -> bool:
    """TM 좌표로 그럴듯한가. 둘 다 1,000 미만이면 위도·경도(도 단위)가 잘못 들어온 값으로 본다."""
    if abs(x) < 1_000 and abs(y) < 1_000:
        return False
    return _TM_X[0] < x < _TM_X[1] and _TM_Y[0] < y < _TM_Y[1]


def parse_store(item: dict[str, Any]) -> FacilityRecord | None:
    """생활_대규모점포 조회서비스 한 건 → FacilityRecord.

    실제 응답(2026-11-19): MNG_NO(고유 ID), BPLC_NM, BZSTAT_SE_NM(업태), SALS_STTS_CD(01=영업),
    ROAD_NM_ADDR·LOTNO_ADDR, CRD_INFO_X·CRD_INFO_Y(EPSG:5174, 약 12%는 빈 문자열). 값은 모두 문자열.
    """
    category = _text(item, "BZSTAT_SE_NM")
    if category not in STORE_CATEGORIES or _text(item, "SALS_STTS_CD") not in ("", "01"):
        return None
    source_id, name = _text(item, "MNG_NO"), _text(item, "BPLC_NM")
    if not source_id or not name:
        return None
    xy: tuple[float, float] | None
    try:
        x, y = float(_text(item, "CRD_INFO_X")), float(_text(item, "CRD_INFO_Y"))
        xy = (x, y) if _is_tm(x, y) else None
    except ValueError:
        xy = None
    return FacilityRecord(
        kind=FacilityKind.STORE,
        category=category,
        name=name,
        address=_text(item, "ROAD_NM_ADDR") or _text(item, "LOTNO_ADDR") or None,
        lng=xy[0] if xy else None,
        lat=xy[1] if xy else None,
        source=FacilitySource.LARGE_STORE,
        source_id=source_id,
        source_date=parse_date(_text(item, "LAST_MDFCN_PNT")),
        srid=STORE_SRID,
    )


def parse_kindergarten(item: dict[str, Any]) -> FacilityRecord | None:
    """유치원알리미 기본현황(basicInfo2) 한 건 → FacilityRecord.

    실제 응답(2026-11-26, 서초구 24곳·수원 장안구 37곳): kindercode(고유 ID), kindername, establish(공립·사립(법인) 등),
    addr(도로명), lttdcdnt·lngtcdnt(위도·경도 문자열, WGS84), odate(개원일 YYYYMMDD). 폐원은 목록에 없다.
    """
    source_id, name = _text(item, "kindercode"), _text(item, "kindername")
    if not source_id or not name:
        return None
    point = parse_point(item.get("lngtcdnt"), item.get("lttdcdnt"))
    return FacilityRecord(
        kind=FacilityKind.KINDERGARTEN,
        category=_text(item, "establish") or "유치원",
        name=name,
        address=_text(item, "addr") or None,
        lng=point[0] if point else None,
        lat=point[1] if point else None,
        source=FacilitySource.KINDERGARTEN,
        source_id=source_id,
        source_date=None,
    )


def parse_pharmacy(item: dict[str, Any]) -> FacilityRecord | None:
    """약국정보서비스 getParmacyBasisList 한 건 → FacilityRecord.

    실제 응답(2026-11-26, 전국 25,848곳): ykiho(고유 ID), yadmNm, clCd 81(약국), addr, XPos·YPos(WGS84 문자열), estbDd.
    병원정보와 같은 형식이고 폐업 약국은 목록에 없다.
    """
    source_id, name = _text(item, "ykiho"), _text(item, "yadmNm")
    if not source_id or not name:
        return None
    point = parse_point(item.get("XPos"), item.get("YPos"))
    return FacilityRecord(
        kind=FacilityKind.PHARMACY,
        category="약국",
        name=name,
        address=_text(item, "addr") or None,
        lng=point[0] if point else None,
        lat=point[1] if point else None,
        source=FacilitySource.HIRA_PHARMACY,
        source_id=source_id,
        source_date=None,
    )


# 공원: 도시공원법의 공원 구분 중 동네 생활 시설로 볼 만한 것(사용자 요청 2026-11-26, 범위는 이 목록).
# 어린이공원·소공원은 전체의 절반이 넘고 아주 작아 지도 아이콘이 넘쳐서 뺀다. 묘지공원·기타도 뺀다.
PARK_CATEGORIES = (
    "근린공원",
    "역사공원",
    "문화공원",
    "수변공원",
    "체육공원",
    "생태공원",
    "도시자연공원",
    "도시농업공원",
    "방재공원",
)


def parse_park(item: dict[str, Any]) -> FacilityRecord | None:
    """전국도시공원정보표준데이터 한 건 → FacilityRecord. 범위 밖 공원은 None.

    실제 응답(2026-11-26, 전국 18,376곳): manageNo(관리번호), parkNm, parkSe(근린공원 등), rdnmadr·lnmadr,
    latitude·longitude(WGS84 문자열), parkAr(면적 ㎡), referenceDate.
    """
    category = _text(item, "parkSe")
    if category not in PARK_CATEGORIES:
        return None
    source_id, name = _text(item, "manageNo"), _text(item, "parkNm")
    if not source_id or not name:
        return None
    point = parse_point(item.get("longitude"), item.get("latitude"))
    return FacilityRecord(
        kind=FacilityKind.PARK,
        category=category,
        name=name,
        address=_text(item, "rdnmadr") or _text(item, "lnmadr") or None,
        lng=point[0] if point else None,
        lat=point[1] if point else None,
        source=FacilitySource.PARK_STD,
        source_id=source_id,
        source_date=parse_date(_text(item, "referenceDate")),
    )
