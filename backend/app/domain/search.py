"""검색어 정리와 순위 규칙 (순수 함수)."""

MIN_QUERY_LENGTH = 2  # 한 글자("동", "중")는 결과가 너무 많아 의미가 없다


def normalize_query(raw: str) -> str:
    """공백을 모두 뺀다. DB 인덱스도 공백을 뺀 이름에 걸려 있어 "도안 우미린" = "도안우미린"으로 찾는다."""
    return "".join(raw.split())


def like_pattern(query: str) -> str:
    """부분 일치용 ILIKE 패턴. 사용자가 넣은 %, _, \\ 는 와일드카드가 아닌 글자로 다룬다.

    escape 안 하면 "%"만 넣어도 전체가 검색된다(의도치 않은 대량 조회).
    """
    escaped = query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


# 행정구역 이름 끝의 단위 글자. "유성구"를 "유성"으로도 정확히 맞게 본다.
_ADMIN_SUFFIXES = (
    "특별자치시",
    "특별자치도",
    "특별시",
    "광역시",
    "시",
    "군",
    "구",
    "읍",
    "면",
    "동",
    "가",
    "리",
)


def rank(name: str, query: str, *, is_region: bool = False) -> int:
    """작을수록 앞. 이름이 정확히 같으면 0, 검색어로 시작하면 1, 중간에 포함되면 2.

    동네(is_region)는 끝의 행정 단위 글자를 떼고도 비교한다: "유성" → 유성구도 0.
    """
    compact = "".join(name.split())
    if compact == query:
        return 0
    if is_region:
        for suffix in _ADMIN_SUFFIXES:
            if compact.endswith(suffix) and compact[: -len(suffix)] == query:
                return 0
    if compact.startswith(query):
        return 1
    return 2
