"""서울 정비구역 분류 규칙(domain/redevelopment.py)."""

from datetime import date

from app.domain.redevelopment import StageGroup, stage_group, zone_properties


def test_stage_groups() -> None:
    assert stage_group("대상지선정") is StageGroup.PLAN
    assert stage_group("위원회심의") is StageGroup.PLAN
    assert stage_group("구역지정") is StageGroup.DESIGNATED
    assert stage_group("관리지역고시") is StageGroup.DESIGNATED
    assert stage_group("조합설립인가") is StageGroup.ASSOCIATION
    assert stage_group("관리처분계획인가") is StageGroup.ASSOCIATION
    assert stage_group("착공") is StageGroup.CONSTRUCTION
    # 끝난 곳은 지도에 넣지 않는다
    assert stage_group("준공") is None
    assert stage_group("준공(일부)") is None
    assert stage_group("보류") is None


def test_zone_properties_keeps_only_redevelopment_types() -> None:
    base = {
        "PRESENT_SN": "11140UQ120PS1",
        "SCLAS_CL": "BZ103",
        "PROPEL_CD": "PP0206",
        "DGM_NM": "신당10",
        "DGM_AR": 63893.4,
        "SIGNGU_SE": "11140",
        "CREATE_DAT": date(2026, 9, 1),
    }
    p = zone_properties(base)
    assert p is not None
    assert (p["kind"], p["category"], p["stage"], p["stage_group"], p["stage_label"]) == (
        "재개발(주택정비형)",
        "정비사업",
        "조합설립인가",
        "association",
        "조합·인가",
    )
    assert p["area_m2"] == 63893 and p["updated"] == "2026-09-01"
    assert zone_properties({**base, "SCLAS_CL": "BZ303"}) is None  # 청년안심주택(역세권 사업): 제외
    assert zone_properties({**base, "SCLAS_CL": "BZ203"}) is None  # 자율주택: 제외
    assert zone_properties({**base, "PROPEL_CD": "PP0211"}) is None  # 준공: 제외
    assert zone_properties({**base, "PROPEL_CD": "PP9999"}) is None  # 모르는 단계: 제외
