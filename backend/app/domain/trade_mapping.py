"""실거래 응답 항목(문자열 사전) 하나를 저장할 거래 기록으로 바꾼다.

유형마다 필드가 다르다(실제 응답으로 확인, ADR-0002).
- 아파트: aptNm(단지명), aptDong(동), excluUseAr(전용면적), floor
- 오피스텔: offiNm(단지명), excluUseAr, floor
- 단독·다가구: houseType("단독"/"다가구"), totalFloorAr(연면적), plottageAr(대지면적), 지번 일부 가림, 층 없음
- 연립·다세대: 아직 승인이 반영되지 않아 응답을 보지 못했다. 응답을 확인한 뒤 매핑을 추가한다.

같은 거래가 여러 행으로 올 수 있다(실제 응답으로 확인, 2026-11-18).
- 신고 후 해제되고 다시 신고되면, 해제 행(cdealType "O")과 정상 행이 둘 다 온다.
- 같은 날·같은 층·같은 면적·같은 가격으로 서로 다른 호실이 거래되면, 구분할 값이 없는 행이 둘 온다.
그래서 행을 합치지 않는다. 속성이 같은 행끼리는 순번을 붙여(assign_dedup_keys) 모두 따로 저장한다.
"""

from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal

from app.domain.housing import HousingType
from app.domain.trade_parsing import (
    DealKind,
    make_dedup_key,
    parse_amount_manwon,
    parse_area_m2,
    parse_canceled,
    parse_canceled_on,
    parse_deal_date,
    parse_deal_kind,
    parse_floor,
    parse_optional_area_m2,
    parse_optional_int,
)

Item = dict[str, str]

# 유형별 단지명 필드. 단독·다가구는 단지가 없다.
_COMPLEX_NAME_FIELD = {
    HousingType.APARTMENT: "aptNm",
    HousingType.OFFICETEL: "offiNm",
}


@dataclass(frozen=True)
class TradeRecord:
    identity: str  # 거래 속성(해제 여부 제외)으로 만든 키. 같은 값이면 "같아 보이는 행"이다
    dedup_key: str  # 저장용 고유 키 = identity + 순번 (assign_dedup_keys가 채운다)
    housing_type: HousingType
    region_code: str
    complex_name: str | None  # 단지명. 단지 테이블과 연결할 때 쓴다
    jibun: str
    build_year: int | None
    deal_date: date
    price_krw: int
    area_m2: Decimal | None  # 전용면적. 단독·다가구는 None
    plot_area_m2: Decimal | None  # 대지면적(단독·다가구)
    total_floor_area_m2: Decimal | None  # 연면적(단독·다가구)
    floor: int | None
    deal_kind: DealKind
    canceled: bool
    canceled_on: date | None


def _get(item: Item, field: str) -> str:
    return (item.get(field) or "").strip()


def map_item(item: Item, housing_type: HousingType, region_code: str) -> TradeRecord:
    if housing_type is HousingType.ROW_HOUSE:
        raise NotImplementedError("연립·다세대 응답 형식을 아직 확인하지 못했다(ADR-0002).")

    detached = housing_type is HousingType.DETACHED
    name_field = _COMPLEX_NAME_FIELD.get(housing_type)
    complex_name = (_get(item, name_field) or None) if name_field else None
    deal_date = parse_deal_date(item["dealYear"], item["dealMonth"], item["dealDay"])
    area = None if detached else parse_area_m2(item["excluUseAr"])
    plot = parse_optional_area_m2(item.get("plottageAr")) if detached else None
    total_floor = parse_optional_area_m2(item.get("totalFloorAr")) if detached else None
    floor = None if detached else parse_floor(item.get("floor"))

    identity = make_dedup_key(
        housing_type.value,
        region_code,
        complex_name,
        _get(item, "aptDong"),
        _get(item, "jibun"),
        _get(item, "houseType"),
        deal_date.isoformat(),
        _get(item, "dealAmount"),
        area,
        plot,
        total_floor,
        floor,
        _get(item, "buildYear"),
    )
    return TradeRecord(
        identity=identity,
        dedup_key=identity,  # 임시값. 저장 전에 assign_dedup_keys로 순번을 붙인다
        housing_type=housing_type,
        region_code=region_code,
        complex_name=complex_name,
        jibun=_get(item, "jibun"),
        build_year=parse_optional_int(item.get("buildYear")),
        deal_date=deal_date,
        price_krw=parse_amount_manwon(item["dealAmount"]),
        area_m2=area,
        plot_area_m2=plot,
        total_floor_area_m2=total_floor,
        floor=floor,
        deal_kind=parse_deal_kind(item.get("dealingGbn")),
        canceled=parse_canceled(item.get("cdealType")),
        canceled_on=parse_canceled_on(item.get("cdealDay")),
    )


def assign_dedup_keys(records: list[TradeRecord]) -> list[TradeRecord]:
    """같아 보이는 행(identity가 같은 행)에 순번을 붙여 저장용 키를 만든다.

    순번은 응답 안에서의 순서가 아니라 (해제 여부, 해제일) 순서로 정한다. 그래야 다시 받아도 같은 키가 나온다.
    한 달치를 통째로 교체하므로(services.ingest) 키는 그 달 안에서만 겹치지 않으면 된다.
    """
    groups: dict[str, list[TradeRecord]] = defaultdict(list)
    for r in records:
        groups[r.identity].append(r)
    result: list[TradeRecord] = []
    for identity, group in groups.items():
        group.sort(key=lambda r: (r.canceled, r.canceled_on or r.deal_date))
        for n, r in enumerate(group):
            result.append(replace(r, dedup_key=make_dedup_key(identity, n)))
    return result
