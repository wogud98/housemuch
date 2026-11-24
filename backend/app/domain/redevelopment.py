"""서울 재개발·재건축 등 정비구역(서울시 도시계획사업 「서울플랜+」 UQ120) 분류 규칙.

원자료: 서울 열린데이터광장 OA-22712(SHP, 반기 갱신, 이용 제한 없음, "법적 효력 없는 참고자료").
코드 뜻은 같은 묶음의 「서울플랜+코드정의표(대민용).xlsx」(2026.09판)에서 옮겼다.
지도에 넣는 사업(사용자 결정 2026-11-23): 정비사업(신속통합기획·재개발·재건축·주거환경개선),
소규모 정비(모아타운·가로주택·소규모 재건축/재개발, 자율주택 제외), 재정비촉진(뉴타운).
역세권(장기전세·청년안심·미리내집)·국토부·기타 사업은 재개발이 아니라서 넣지 않는다.
"""

import re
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
        "source": "seoulplan",
    }


# ── 서울 밖 정비구역: 국토부 연속주제도(브이월드 LSMD_CONT) ─────────────────────────────
# UD602 정비구역(도시및주거환경정비법), UD603 재정비촉진지구(도시재정비법). 시·도별 SHP, EPSG:5186.
# 칸은 이름(ALIAS)·비고(REMARK)·고시일(NTFDATE)·시군구 코드(COL_ADM_SE)뿐이라 추진 단계와 사업 유형이 없다.
# 유형은 이름에 든 말로 짐작하고, 단계는 "정보 없음"으로 둔다(사용자 결정 2026-11-24: 서울은 서울플랜+ 그대로).
NATIONAL_LAYERS = ("UD602", "UD603")
UNKNOWN_STAGE = "unknown"
UNKNOWN_STAGE_LABEL = "단계 정보 없음"
NATIONAL_ATTRIBUTION = "국토교통부 연속주제도(브이월드)"
# 브이월드는 시·도 코드가 바뀐 지역의 옛 파일도 함께 준다(강원 42 2023-01판, 전북 45 2024-01판,
# 광주 29·전남 46 2026-06판). 새 코드(51·52·12) 파일과 같은 구역이 다른 번호로 또 들어 있어 옛 파일은 쓰지 않는다
RETIRED_SIDO = frozenset({"42", "45", "29", "46"})
# 이보다 작은 조각(도로 조각 등 1~200㎡)은 구역이 아니라 그리지 않는다
NATIONAL_MIN_AREA_M2 = 200
_FILE = re.compile(r"(UD60[23])_(\d{2})_\d{6}")


def national_file(name: str) -> str | None:
    """파일 이름(LSMD_CONT_UD602_26_202611.shp) → UD602/UD603. 다른 파일·옛 시·도 코드·5174 판이면 None."""
    m = _FILE.search(name)
    if m is None or m.group(2) in RETIRED_SIDO:
        return None
    return m.group(1)


# 구역이 아니라 구역 안의 땅 쓰임 조각(도로·보행통로·용지 등)은 넣지 않는다. 2026-11 파일에서 확인한 이름들.
# 단 구역을 뜻하는 말(_ZONE_WORDS)이 함께 있으면 구역이다(예: 창원 용지동의 "용지1구역 재건축")
_PIECE_WORDS = (
    "용지",
    "도로",
    "보행통로",
    "구거",
    "공동이용시설",
    "기반시설",
    "주차장",
    "공공청사",
    "지적재조사",
)
# 이름 대신 메모가 적힌 칸(예: "(자세한사항은 별도문의 : 건축과)")은 이름으로 쓰지 않는다
_ZONE_WORDS = ("구역", "지구", "재개발", "재건축", "주거환경", "정비사업", "촉진")


def _is_piece(text_: str) -> bool:
    return any(w in text_ for w in _PIECE_WORDS) and not any(w in text_ for w in _ZONE_WORDS)


_NOTE_WORDS = ("문의", "협의", "고시", "변경", "참조", "완료", "\n", "\r")
_GENERIC_NAMES = ("정비구역", "재정비촉진구역", "재정비촉진지구")


def _national_kind(layer: str, text_: str) -> ZoneType:
    if layer == "UD603":
        if "존치" in text_:
            return ZoneType("존치관리구역", "재정비촉진")
        if "지구" in text_ and "구역" not in text_:
            return ZoneType("재정비촉진지구", "재정비촉진")
        return ZoneType("재정비촉진구역", "재정비촉진")
    if "재건축" in text_:
        return ZoneType("재건축", "정비사업")
    if "주거환경" in text_:
        return ZoneType("주거환경개선", "정비사업")
    if "도시환경" in text_ or "도시정비형" in text_:
        return ZoneType("재개발(도시정비형)", "정비사업")
    if "재개발" in text_:
        return ZoneType("재개발", "정비사업")
    return ZoneType("정비구역", "정비사업")


def _clean_name(raw: str) -> str:
    """메모가 섞인 이름을 다듬는다. 이름으로 쓸 수 없으면 빈 문자열."""
    name = raw.strip()
    if "(" in name and name.index("(") > 0:  # "김포 재정비촉진지구(도시관리과 협의요함)" → 앞부분만
        head = name[: name.index("(")].strip()
        if any(w in name[len(head) :] for w in _NOTE_WORDS):
            name = head
    if not name or any(w in name for w in _NOTE_WORDS) or len(name) > 30 or name.startswith("("):
        return ""
    return name


def _notified(raw: str) -> str:
    s = raw.strip()
    return f"{s[:4]}-{s[4:6]}-{s[6:8]}" if len(s) == 8 and s.isdigit() else ""


def national_zone_properties(record: dict[str, Any], layer: str) -> dict[str, Any] | None:
    """연속주제도 SHP 한 줄 → 지도 속성(서울플랜+와 같은 칸). 서울·땅 쓰임 조각이면 None.

    면적(area_m2)은 도형에서 따로 구해 넣는다(원본에 면적 칸이 없다).
    """
    sigungu = str(record.get("COL_ADM_SE") or "").strip()
    if layer not in NATIONAL_LAYERS or sigungu.startswith("11"):  # 서울은 서울플랜+(단계 정보 있음)
        return None
    alias, remark = str(record.get("ALIAS") or ""), str(record.get("REMARK") or "")
    if _is_piece(alias) or (not alias.strip() and _is_piece(remark)):
        return None
    kind = _national_kind(layer, f"{alias} {remark}")
    name = next(
        (n for n in (_clean_name(alias), _clean_name(remark)) if n and n not in _GENERIC_NAMES), ""
    )
    notified = _notified(str(record.get("NTFDATE") or ""))
    return {
        "id": str(record.get("MNUM") or ""),
        "name": name or kind.label,
        "kind": kind.label,
        "category": kind.category,
        "stage": "",
        "stage_group": UNKNOWN_STAGE,
        "stage_label": UNKNOWN_STAGE_LABEL,
        "area_m2": 0,
        "sigungu": sigungu,
        "updated": notified,
        "source": "vworld",
    }
