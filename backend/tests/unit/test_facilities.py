"""생활 시설 변환 규칙 테스트 (app/domain/facilities.py)."""

from datetime import date

from app.domain.facilities import (
    FacilityKind,
    FacilitySource,
    parse_date,
    parse_hospital,
    parse_kindergarten,
    parse_park,
    parse_pharmacy,
    parse_point,
    parse_school,
    parse_store,
)

# 실제 응답(2026-11-19) 한 건에서 필요한 필드만 옮김
SCHOOL = {
    "schoolId": "B000003917",
    "schoolNm": "안산부곡초등학교",
    "schoolSe": "초등학교",
    "operSttus": "운영",
    "lnmadr": "경기도 안산시 상록구 부곡동 680",
    "rdnmadr": "경기도 안산시 상록구 부곡로 73",
    "latitude": "37.32919",
    "longitude": "126.8566",
    "referenceDate": "2026-10-01",
}


def test_school_is_parsed() -> None:
    r = parse_school(SCHOOL)
    assert r is not None
    assert (r.kind, r.category, r.name) == (FacilityKind.SCHOOL, "초등학교", "안산부곡초등학교")
    assert r.address == "경기도 안산시 상록구 부곡로 73"  # 도로명 우선
    assert (r.lng, r.lat) == (126.8566, 37.32919)
    assert (r.source, r.source_id, r.source_date) == (
        FacilitySource.SCHOOL_STD,
        "B000003917",
        date(2026, 10, 1),
    )


def test_out_of_scope_schools_are_skipped() -> None:
    assert parse_school({**SCHOOL, "schoolSe": "특수학교"}) is None
    assert parse_school({**SCHOOL, "operSttus": "폐(원)교"}) is None
    assert parse_school({**SCHOOL, "schoolId": ""}) is None


def test_school_without_coordinates_keeps_address_for_geocoding() -> None:
    r = parse_school({**SCHOOL, "latitude": "", "longitude": ""})
    assert r is not None
    assert (r.lng, r.lat) == (None, None)
    assert r.address


def test_point_outside_korea_or_blank_is_rejected() -> None:
    assert parse_point("127.0", "37.5") == (127.0, 37.5)
    assert parse_point("0", "0") is None
    assert parse_point("", None) is None
    assert parse_point("37.5", "127.0") is None  # 위도·경도가 뒤바뀐 값


def test_date_formats() -> None:
    assert parse_date("2026-10-01") == date(2026, 10, 1)
    assert parse_date("20261001") == date(2026, 10, 1)
    assert parse_date("2026-13-01") is None
    assert parse_date("") is None


# 실제 응답(2026-11-19) 모양: 좌표·종별코드가 숫자 또는 문자열로 섞여 온다
HOSPITAL = {
    "ykiho": "JDQ4MTYyMiM1MSMkMSMkMCMkODkkMzgxMzUxIzExIyQxIyQzIyQ3OSQ0NjEwMDIjNjEjJDEjJDgjJDgz",
    "yadmNm": "가톨릭대학교 성빈센트병원",
    "clCd": 11,
    "addr": "경기도 수원시 팔달구 중부대로 93",
    "XPos": 127.0274271,
    "YPos": "37.2779855",
}


def test_hospital_is_parsed_with_mixed_types() -> None:
    r = parse_hospital(HOSPITAL)
    assert r is not None
    assert (r.kind, r.category) == (FacilityKind.HOSPITAL, "종합병원")
    assert (r.lng, r.lat) == (127.0274271, 37.2779855)
    assert (r.source, r.srid) == (FacilitySource.HIRA, 4326)
    top = parse_hospital({**HOSPITAL, "clCd": "01"})
    assert top is not None and top.category == "상급종합병원"


def test_clinics_are_out_of_scope() -> None:
    assert parse_hospital({**HOSPITAL, "clCd": "31"}) is None  # 의원
    assert parse_hospital({**HOSPITAL, "ykiho": ""}) is None


STORE = {
    "MNG_NO": "2026390037307500001",
    "BPLC_NM": "롯데백화점 청량리점",
    "BZSTAT_SE_NM": "백화점",
    "STOR_SE_NM": "",  # 옛 자료는 대규모/준대규모 구분이 비어 있다
    "SALS_STTS_CD": "01",
    "ROAD_NM_ADDR": "서울특별시 동대문구 왕산로 214",
    "LOTNO_ADDR": "서울특별시 동대문구 전농동 588-1",
    "CRD_INFO_X": "203917.4627",
    "CRD_INFO_Y": "452951.9985",
    "LAST_MDFCN_PNT": "2026-11-06 16:50:28",
}


def test_store_keeps_tm_coordinates_for_db_transform() -> None:
    r = parse_store(STORE)
    assert r is not None
    assert (r.kind, r.category, r.name) == (FacilityKind.STORE, "백화점", "롯데백화점 청량리점")
    assert (r.lng, r.lat, r.srid) == (203917.4627, 452951.9985, 5174)  # 변환은 PostGIS가 한다
    assert r.source_date == date(2026, 11, 6)


def test_store_scope_and_bad_coordinates() -> None:
    assert parse_store({**STORE, "BZSTAT_SE_NM": "구분없음"}) is None  # 기업형 슈퍼 등
    assert parse_store({**STORE, "SALS_STTS_CD": "03"}) is None  # 폐업
    blank = parse_store({**STORE, "CRD_INFO_X": "", "CRD_INFO_Y": ""})
    assert blank is not None and (blank.lng, blank.lat) == (None, None)
    weird = parse_store({**STORE, "CRD_INFO_X": "127.04", "CRD_INFO_Y": "37.58"})
    assert weird is not None and weird.lng is None  # TM 좌표가 아닌 값은 버린다


# 유치원알리미 실제 응답(2026-11-26, 서초구) 한 건에서 필요한 필드만 옮김
KINDERGARTEN = {
    "kindercode": "196f00e6-793a-4f41-bcef-99bef725d1f3",
    "kindername": "한신유치원",
    "establish": "사립(법인)",
    "addr": "서울특별시 서초구 잠원로3길 31",
    "lttdcdnt": "37.5093620298",
    "lngtcdnt": "127.0049991855",
}


def test_kindergarten_is_parsed() -> None:
    r = parse_kindergarten(KINDERGARTEN)
    assert r is not None
    assert r.kind is FacilityKind.KINDERGARTEN and r.source is FacilitySource.KINDERGARTEN
    assert (r.name, r.category) == ("한신유치원", "사립(법인)")
    assert r.lng is not None and r.lat is not None and abs(r.lat - 37.50936) < 1e-4


def test_kindergarten_without_id_or_coordinates() -> None:
    assert parse_kindergarten({**KINDERGARTEN, "kindercode": ""}) is None
    r = parse_kindergarten({**KINDERGARTEN, "lttdcdnt": "", "lngtcdnt": ""})
    assert r is not None and r.lng is None  # 좌표가 없으면 주소로 좌표 찾기 대상


# 약국정보서비스 실제 응답(2026-11-26) 한 건에서 필요한 필드만 옮김
PHARMACY = {
    "ykiho": "JDU4MTI3MSM2MSMkMSMkMiMkMDMkMzgxMzUxIzEx",
    "yadmNm": "생명샘약국",
    "clCd": "81",
    "addr": "인천광역시 미추홀구 염전로168번길 15, 106호 (도화동)",
    "XPos": "126.6608656",
    "YPos": "37.4769708",
}


def test_pharmacy_is_parsed() -> None:
    r = parse_pharmacy(PHARMACY)
    assert r is not None
    assert (r.kind, r.source, r.category) == (
        FacilityKind.PHARMACY,
        FacilitySource.HIRA_PHARMACY,
        "약국",
    )
    assert r.lng is not None and abs(r.lng - 126.66087) < 1e-4


# 전국도시공원정보표준데이터 실제 응답(2026-11-26) 한 건
PARK = {
    "manageNo": "41287-00055",
    "parkNm": "국제전시2단계(제1호문화공원)",
    "parkSe": "문화공원",
    "rdnmadr": "",
    "lnmadr": "경기도 고양시 일산서구 대화동 2718",
    "latitude": "37.66684436",
    "longitude": "126.7432461",
    "referenceDate": "2025-12-15",
}


def test_park_is_parsed_with_lot_address_fallback() -> None:
    r = parse_park(PARK)
    assert r is not None
    assert (r.kind, r.category) == (FacilityKind.PARK, "문화공원")
    assert r.address == "경기도 고양시 일산서구 대화동 2718"  # 도로명이 비면 지번
    assert r.source_date == date(2025, 12, 15)


def test_small_parks_are_out_of_scope() -> None:
    for kind in ("어린이공원", "소공원", "묘지공원", "기타"):
        assert parse_park({**PARK, "parkSe": kind}) is None
