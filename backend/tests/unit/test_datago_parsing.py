"""실제 공공데이터포털 응답(tests/fixtures/datago/)으로 파싱·매핑을 검증한다."""

from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest

from app.clients.datago import DatagoError, parse_region_response, parse_trade_response
from app.domain.housing import HousingType, RegionLevel, level_of
from app.domain.regions import RegionIndex, RegionRow
from app.domain.trade_mapping import assign_dedup_keys, map_item
from app.domain.trade_parsing import DealKind

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "datago"


def fixture(name: str) -> str:
    return (FIXTURES / name).read_text()


@pytest.fixture(scope="module")
def index() -> RegionIndex:
    rows = []
    for name in ("stan_regin_cd_30200.json", "stan_regin_cd_43730.json"):
        page = parse_region_response(fixture(name))
        rows += [RegionRow(r["region_cd"], r["locatadd_nm"]) for r in page.rows]
    return RegionIndex(rows)


def test_apartment_response_is_parsed() -> None:
    page = parse_trade_response(fixture("apt_trade_30200_202610.xml"))
    assert page.total_count == 450
    assert len(page.items) == 3
    first = page.items[0]
    assert first["aptNm"] == "도안우미린트리쉐이드"
    assert first["dealAmount"] == "68,630"
    assert first["cdealType"] == " "  # 해제가 아니면 공백 한 칸


def test_gateway_error_becomes_datago_error() -> None:
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?><OpenAPI_ServiceResponse><cmmMsgHeader>'
        "<errMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</errMsg><returnReasonCode>30</returnReasonCode>"
        "</cmmMsgHeader></OpenAPI_ServiceResponse>"
    )
    with pytest.raises(DatagoError, match="SERVICE_KEY_IS_NOT_REGISTERED_ERROR"):
        parse_trade_response(xml)


def test_xml_entity_attack_is_rejected() -> None:
    # 엔티티 확장 공격(billion laughs 축소판). defusedxml은 엔티티 선언 자체를 거부한다.
    evil = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><response>&a;</response>'
    with pytest.raises(Exception, match="(?i)entit"):
        parse_trade_response(evil)


def test_region_response_is_parsed() -> None:
    page = parse_region_response(fixture("stan_regin_cd_30200.json"))
    assert page.total_count == 54
    assert {r["locallow_nm"] for r in page.rows} >= {"봉명동", "죽동", "용계동"}


def test_region_codes_have_expected_levels() -> None:
    assert level_of("3000000000") is RegionLevel.SIDO
    assert level_of("3020000000") is RegionLevel.SIGUNGU
    assert level_of("3020011100") is RegionLevel.DONG
    assert level_of("4373025021") is RegionLevel.RI


def test_index_resolves_dong_and_county_ri(index: RegionIndex) -> None:
    assert index.resolve("30200", "봉명동") == "3020011100"
    ri = index.resolve("43730", "옥천읍 서정리")
    assert ri is not None and ri.startswith("43730250") and level_of(ri) is RegionLevel.RI
    assert index.resolve("43730", "옥천읍") == "4373025000"
    assert index.resolve("30200", "없는동") is None


def test_index_ignores_hanja_in_parentheses(index: RegionIndex) -> None:
    # 실제 전국 수집에서 나온 형식: "진량읍 평사리 (平沙)". 옥천군 샘플에 같은 모양을 만들어 확인한다.
    assert index.resolve("43730", "옥천읍 서정리 (西亭)") == index.resolve("43730", "옥천읍 서정리")


def test_every_fixture_trade_maps_to_a_region(index: RegionIndex) -> None:
    for name in (
        "apt_trade_30200_202610.xml",
        "offi_trade_30200_202610.xml",
        "sh_trade_30200_202610.xml",
        "sh_trade_43730_202610.xml",
        "rh_trade_30200_202610.xml",
    ):
        for item in parse_trade_response(fixture(name)).items:
            assert index.resolve(item["sggCd"], item["umdNm"]) is not None, (name, item["umdNm"])


def test_apartment_item_maps_to_record(index: RegionIndex) -> None:
    item = parse_trade_response(fixture("apt_trade_30200_202610.xml")).items[0]
    code = index.resolve(item["sggCd"], item["umdNm"])
    assert code is not None
    record = map_item(item, HousingType.APARTMENT, code)
    assert record.complex_name == "도안우미린트리쉐이드"
    assert record.price_krw == 686_300_000
    assert record.area_m2 == Decimal("84.75")
    assert record.floor == 33
    assert record.deal_date == date(2026, 10, 6)
    assert record.deal_kind is DealKind.BROKERED
    assert record.canceled is False
    assert record.plot_area_m2 is None


def test_detached_item_has_no_exclusive_area(index: RegionIndex) -> None:
    item = parse_trade_response(fixture("sh_trade_30200_202610.xml")).items[0]
    code = index.resolve(item["sggCd"], item["umdNm"])
    assert code is not None
    record = map_item(item, HousingType.DETACHED, code)
    assert record.area_m2 is None
    assert record.plot_area_m2 == Decimal("269.80")
    assert record.total_floor_area_m2 == Decimal("246.48")
    assert record.floor is None
    assert record.complex_name is None
    assert record.price_krw == 990_000_000


def test_identity_ignores_cancel_status(index: RegionIndex) -> None:
    item = parse_trade_response(fixture("apt_trade_30200_202610.xml")).items[0]
    code = index.resolve(item["sggCd"], item["umdNm"])
    assert code is not None
    active = map_item(item, HousingType.APARTMENT, code)
    canceled = map_item(
        {**item, "cdealType": "O", "cdealDay": "26.11.04"}, HousingType.APARTMENT, code
    )
    assert canceled.canceled is True
    assert canceled.canceled_on == date(2026, 11, 4)  # 실제 응답 형식 "26.11.04"
    assert active.identity == canceled.identity  # 속성은 같다


def test_look_alike_rows_are_all_kept(index: RegionIndex) -> None:
    """해제 행 + 재신고 행, 또는 구분할 수 없는 두 거래가 와도 모두 따로 저장된다(실제 응답에서 확인)."""
    item = parse_trade_response(fixture("apt_trade_30200_202610.xml")).items[0]
    code = index.resolve(item["sggCd"], item["umdNm"])
    assert code is not None
    rows = [
        map_item({**item, "cdealType": "O", "cdealDay": "26.11.04"}, HousingType.APARTMENT, code),
        map_item(item, HousingType.APARTMENT, code),
        map_item(item, HousingType.APARTMENT, code),
    ]

    keyed = assign_dedup_keys(rows)

    assert len({r.dedup_key for r in keyed}) == 3
    assert sum(r.canceled for r in keyed) == 1
    # 순서를 바꿔 받아도 같은 키가 나온다(다시 수집해도 안정적)
    assert {r.dedup_key for r in assign_dedup_keys(list(reversed(rows)))} == {
        r.dedup_key for r in keyed
    }


def test_row_house_item_maps_to_record(index: RegionIndex) -> None:
    item = parse_trade_response(fixture("rh_trade_30200_202610.xml")).items[0]
    code = index.resolve(item["sggCd"], item["umdNm"])
    assert code is not None
    record = map_item(item, HousingType.ROW_HOUSE, code)
    assert record.complex_name == "성하그린타운"
    assert record.price_krw == 145_000_000
    assert record.area_m2 == Decimal("81.00")
    assert record.floor == 1
