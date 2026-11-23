"""서울 재개발·재건축 등 정비구역(서울시 도시계획사업 「서울플랜+」 UQ120) 분류 규칙.

원자료: 서울 열린데이터광장 OA-22712(SHP, 반기 갱신, 이용 제한 없음, "법적 효력 없는 참고자료").
코드 뜻은 같은 묶음의 「서울플랜+코드정의표(대민용).xlsx」(2026.09판)에서 옮겼다.
지도에 넣는 사업(사용자 결정 2026-11-23): 정비사업(신속통합기획·재개발·재건축·주거환경개선),
소규모 정비(모아타운·가로주택·소규모 재건축/재개발, 자율주택 제외), 재정비촉진(뉴타운).
역세권(장기전세·청년안심·미리내집)·국토부·기타 사업은 재개발이 아니라서 넣지 않는다.
"""

from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from typing import Any


class StageGroup(StrEnum):
    """원본 단계(사업마다 5~11개)를 네 단계로 묶는다."""

    PLAN = "plan"  # 후보지·대상지 선정, 입안, 심의
    DESIGNATED = "designated"  # 구역 지정(관리지역 고시)
    ASSOCIATION = "association"  # 추진위·조합 설립, 건축심의, 사업시행·관리처분 인가
    CONSTRUCTION = "construction"  # 착공 이후(준공 전)


STAGE_LABEL: dict[StageGroup, str] = {
    StageGroup.PLAN: "계획",
    StageGroup.DESIGNATED: "구역 지정",
    StageGroup.ASSOCIATION: "조합·인가",
    StageGroup.CONSTRUCTION: "공사 중",
}


@dataclass(frozen=True)
class ZoneType:
    label: str  # 화면에 보여 줄 사업 이름
    category: str  # 정비사업 / 소규모 정비 / 재정비촉진


# 사업 유형 코드(SCLAS_CL) → 이름. 여기에 없는 코드는 지도에 넣지 않는다
ZONE_TYPES: dict[str, ZoneType] = {
    "BZ101": ZoneType("신속통합기획", "정비사업"),
    "BZ102": ZoneType("재개발(도시정비형)", "정비사업"),
    "BZ103": ZoneType("재개발(주택정비형)", "정비사업"),
    "BZ104": ZoneType("재건축(단독)", "정비사업"),
    "BZ105": ZoneType("재건축(공동)", "정비사업"),
    "BZ107": ZoneType("주거환경개선(관리형)", "정비사업"),
    "BZ108": ZoneType("주거환경개선(정비형)", "정비사업"),
    "BZ201": ZoneType("모아타운", "소규모 정비"),
    "BZ202": ZoneType("가로주택정비", "소규모 정비"),
    "BZ204": ZoneType("소규모재건축", "소규모 정비"),
    "BZ205": ZoneType("소규모재개발", "소규모 정비"),
    "BZ401": ZoneType("재정비촉진지구", "재정비촉진"),
    "BZ402": ZoneType("재정비촉진구역", "재정비촉진"),
    "BZ403": ZoneType("존치정비구역", "재정비촉진"),
    "BZ404": ZoneType("존치관리구역", "재정비촉진"),
}

# 추진 단계 코드(PROPEL_CD) → 원본 단계 이름(위 사업들에 쓰이는 것만)
STAGES: dict[str, str] = {
    "PP0101": "대상지선정(추진중)",
    "PP0102": "대상지선정",
    "PP0103": "기획완료",
    "PP0104": "보류",
    "PP0201": "입안제안",
    "PP0202": "열람공고",
    "PP0203": "위원회심의",
    "PP0204": "구역지정",
    "PP0205": "추진위구성",
    "PP0206": "조합설립인가",
    "PP0207": "건축심의",
    "PP0208": "사업시행인가",
    "PP0209": "관리처분계획인가",
    "PP0210": "착공",
    "PP0211": "준공",
    "PP0301": "대상지선정",
    "PP0302": "정비계획수립",
    "PP0303": "위원회심의",
    "PP0304": "구역지정",
    "PP0305": "사업시행인가",
    "PP0306": "착공",
    "PP0307": "준공(일부)",
    "PP0308": "준공",
    "PP0401": "수립범위 자문",
    "PP0402": "대상지선정",
    "PP0403": "관리지역고시",
    "PP0404": "사전자문",
    "PP0405": "위원회심의",
    "PP0406": "관리지역고시",
    "PP0500": "조합설립인가 추진중(연번부여)",
    "PP0501": "조합설립인가",
    "PP0502": "건축심의",
    "PP0503": "사업시행인가",
    "PP0504": "착공",
    "PP0505": "준공",
    "PP0701": "조합설립추진중",
    "PP0702": "조합설립인가",
    "PP0703": "건축심의",
    "PP0704": "사업시행계획인가",
    "PP0705": "착공",
    "PP0706": "준공",
    "PP1001": "지구지정",
    "PP1002": "지구변경",
    "PP1101": "대상지선정",
    "PP1102": "촉진계획수립(변경)",
    "PP1103": "열람공고",
    "PP1104": "위원회심의",
    "PP1105": "구역지정",
    "PP1107": "추진위구성",
    "PP1108": "조합설립인가",
    "PP1109": "건축심의",
    "PP1110": "사업시행인가",
    "PP1111": "관리처분계획인가",
    "PP1112": "착공",
    "PP1113": "준공",
}

_DONE = ("준공", "보류", "철회", "사업완료")
_CONSTRUCTION = ("착공",)
_DESIGNATED = ("구역지정", "관리지역고시", "지구지정", "지구변경")
_ASSOCIATION = ("추진위", "조합", "인가", "건축심의", "사업계획승인", "주민합의체")


def stage_group(stage_name: str) -> StageGroup | None:
    """원본 단계 이름 → 네 단계. 준공·보류 등 끝난 곳은 None(지도에 넣지 않음)."""
    if any(k in stage_name for k in _DONE):
        return None
    if any(k in stage_name for k in _CONSTRUCTION):
        return StageGroup.CONSTRUCTION
    if any(k in stage_name for k in _ASSOCIATION):
        return StageGroup.ASSOCIATION
    if any(k in stage_name for k in _DESIGNATED):
        return StageGroup.DESIGNATED
    return StageGroup.PLAN


def zone_properties(record: dict[str, Any]) -> dict[str, Any] | None:
    """SHP 한 줄 → 지도 속성. 넣지 않을 구역이면 None."""
    zt = ZONE_TYPES.get(str(record.get("SCLAS_CL") or record.get("ATRB_SE") or ""))
    stage = STAGES.get(str(record.get("PROPEL_CD") or ""))
    if zt is None or stage is None:
        return None
    group = stage_group(stage)
    if group is None:
        return None
    created = record.get("CREATE_DAT")
    return {
        "id": str(record.get("PRESENT_SN") or ""),
        "name": str(record.get("DGM_NM") or "").strip() or zt.label,
        "kind": zt.label,
        "category": zt.category,
        "stage": stage,
        "stage_group": group.value,
        "stage_label": STAGE_LABEL[group],
        "area_m2": round(float(record.get("DGM_AR") or record.get("SHAPE_AREA") or 0)),
        "sigungu": str(record.get("SIGNGU_SE") or ""),
        "updated": created.isoformat() if isinstance(created, date) else str(created or ""),
    }
