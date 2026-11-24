"""정비구역 분류 규칙(domain/redevelopment.py): 서울플랜+, 서울 밖 연속주제도."""

from datetime import date

from app.domain.redevelopment import (
    StageGroup,
    national_file,
    national_zone_properties,
    stage_group,
    zone_properties,
)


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


def _rec(alias: str = "", remark: str = "", sgg: str = "26110", ntf: str = "") -> dict[str, object]:
    return {"ALIAS": alias, "REMARK": remark, "NTFDATE": ntf, "COL_ADM_SE": sgg, "MNUM": "M1"}


def test_national_zone_kinds_and_names() -> None:
    p = national_zone_properties(_rec("영주1재건축정비구역", ntf="20230907"), "UD602")
    assert p is not None
    assert (p["name"], p["kind"], p["category"]) == ("영주1재건축정비구역", "재건축", "정비사업")
    assert (
        p["stage_group"] == "unknown" and p["updated"] == "2023-09-07" and p["source"] == "vworld"
    )
    # 이름 칸이 비면 비고, 둘 다 비면 유형 이름
    r = national_zone_properties(_rec("", "아미4 주거환경개선 정비구역"), "UD602")
    assert (
        r is not None and r["kind"] == "주거환경개선" and r["name"] == "아미4 주거환경개선 정비구역"
    )
    blank = national_zone_properties(_rec(), "UD602")
    assert blank is not None and blank["name"] == "정비구역"
    # 메모는 이름으로 쓰지 않고, 괄호 뒤 메모는 떼어 낸다
    note = national_zone_properties(_rec("(자세한사항은 별도문의 : 건축과)"), "UD602")
    assert note is not None and note["name"] == "정비구역"
    gimpo = national_zone_properties(_rec("김포 재정비촉진지구(도시관리과 협의요함)"), "UD603")
    assert (
        gimpo is not None
        and gimpo["name"] == "김포 재정비촉진지구"
        and gimpo["kind"] == "재정비촉진지구"
    )
    keep = national_zone_properties(_rec("존치관리5구역"), "UD603")
    assert keep is not None and keep["kind"] == "존치관리구역"
    sub = national_zone_properties(_rec("신암6재정비촉진구역"), "UD603")
    assert sub is not None and sub["kind"] == "재정비촉진구역"


def test_national_skips_seoul_and_land_use_pieces() -> None:
    assert national_zone_properties(_rec("사직2 도시환경정비구역", sgg="11110"), "UD602") is None
    for piece in ("공공보행통로", "정비기반시설(도로)", "종교시설용지", "공동주택용지"):
        assert national_zone_properties(_rec(piece), "UD602") is None
    assert national_zone_properties(_rec("", "정비기반시설(구거)"), "UD602") is None
    # 지명에 '용지'가 든 진짜 구역(창원 용지동)은 넣는다
    real = national_zone_properties(_rec("용지1구역 재건축", sgg="48121"), "UD602")
    assert real is not None and real["kind"] == "재건축"
    assert national_zone_properties(_rec("정비구역"), "UD999") is None


def test_national_file_picks_current_5186_files() -> None:
    assert national_file("LSMD_CONT_UD602_26_202611.shp") == "UD602"
    assert national_file("LSMD_CONT_UD603_12_202611.shp") == "UD603"
    assert national_file("LSMD_CONT_UD602_5174_26_202611.shp") is None  # 좌표계가 다른 판
    assert (
        national_file("LSMD_CONT_UD602_45_202401.shp") is None
    )  # 옛 전북 코드(새 코드 52 파일이 있음)
    assert national_file("LSMD_CONT_UD603_42_202301.shp") is None
    assert national_file("UPIS_C_UQ120.shp") is None
