"""생활 시설(학교·병원·마트) 분류 규칙 (T-010).

지도 칩 3개(학교·병원·마트)가 그대로 kind가 된다. category는 칩 안의 세부 종류다.
범위(2026-11-19 사용자 결정): 초·중·고 학교, 병원급 이상 병원, 대형마트·백화점·전통시장.
의원·약국·동네 슈퍼 등은 아이콘이 넘쳐서 넣지 않는다(docs/backlog.md).
"""

from enum import StrEnum


class FacilityKind(StrEnum):
    SCHOOL = "school"  # 학교
    HOSPITAL = "hospital"  # 병원
    STORE = "store"  # 마트(대형마트·백화점·쇼핑몰·전통시장)


class FacilitySource(StrEnum):
    """데이터 출처. (source, source_id)가 시설 하나를 가리킨다."""

    SCHOOL_STD = "school_std"  # 전국초중등학교위치표준데이터(한국교육시설안전원)
    HIRA = "hira"  # 건강보험심사평가원 병원정보서비스
    LARGE_STORE = "large_store"  # 행정안전부 생활_대규모점포 조회서비스
    MARKET_STD = "market_std"  # 전국전통시장표준데이터(소상공인시장진흥공단)
