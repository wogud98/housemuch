"""상담에서 사용자가 말한 지역 글을 지역 이름 목록으로 나눈다(순수 함수).

"경기도 구리, 남양주시 쪽" → ["경기도 구리", "경기도 남양주시"]
- 쉼표·가운뎃점·슬래시·"와/과/랑/및/또는"으로 나눈다.
- "쪽·근처·일대·부근·인근"처럼 위치를 흐리는 말은 뗀다.
- 조사 "으로"는 떼고, "로"는 행정 단위 글자(시·군·구·동·읍·면·도) 바로 뒤일 때만 뗀다.
  (앞에 한 글자 이상 있어야: "구로"의 "구"는 행정 단위가 아님). "종로·구로·을지로"를 자르지 않기 위해서다("구리로"처럼 애매한 글은 그대로 두고
  지역을 찾을 때 "로"를 뗀 이름으로 한 번 더 찾는다, services/chat_tools.resolve_region).
- 뒤 지역이 한 단어면 앞 지역의 상위 이름(예: "경기도")을 붙인다. 시·도 이름이면 붙이지 않는다("경기도 구리, 서울" → 서울).
- 띄어 쓴 시·도 이름마다 다른 지역이다("서울 경기" → 서울, 경기. 시·도 아래에 다른 시·도는 없다, 사용자 제보 2026-11-28:
  "서울 경기권에서 살 수 있는 집?"을 한 지역으로 찾다 실패). 경기도 광주시와 겹치는 "광주"·"광주시"는 시·도로 보지 않는다.
- "경기권·강남권"의 "권"은 뗀다. "수도권"은 서울·인천·경기(수도권정비계획법 제2조·시행령 제2조, rules.json
  capital_code_prefixes와 같은 세 곳).
- 같은 이름은 한 번만, 최대 MAX_REGIONS곳.
"""

import re

MAX_REGIONS = 3
_SPLIT = re.compile(r"\s*(?:,|·|/|\s및\s|\s또는\s|(?<=[가-힣])(?:와|과|랑|이랑)\s)\s*")
_VAGUE = re.compile(
    r"\s*(?:쪽|근처|일대|부근|인근|지역|에서|으로)$|(?<=[가-힣][시군구동읍면도])로$"
)


# 시·도 이름(줄임·전체·옛 이름). "광주"·"광주시"는 경기도 광주시와 겹쳐 빼고 "광주광역시"만
_PROVINCES = frozenset(
    {
        "서울", "서울시", "서울특별시", "부산", "부산시", "부산광역시", "대구", "대구시", "대구광역시",
        "인천", "인천시", "인천광역시", "광주광역시", "대전", "대전시", "대전광역시", "울산", "울산시", "울산광역시",
        "세종", "세종시", "세종특별자치시", "경기", "경기도", "강원", "강원도", "강원특별자치도",
        "충북", "충청북도", "충남", "충청남도", "전북", "전라북도", "전북특별자치도", "전남", "전라남도",
        "경북", "경상북도", "경남", "경상남도", "제주", "제주도", "제주특별자치도",
    }
)  # fmt: skip
CAPITAL_AREA = ("서울", "인천", "경기")
_SPHERE = re.compile(r"(?<=[가-힣]{2})권$")  # "경기권" → "경기"


def _strip_vague(name: str) -> str:
    name = name.strip()
    while (stripped := _VAGUE.sub("", name).strip()) != name:
        name = stripped
    return name


def _by_province(name: str) -> list[str]:
    """한 덩어리 글을 시·도 이름마다 나눈다: "서울 경기권" → ["서울", "경기"], "경기도 광주시" → 그대로."""
    groups: list[list[str]] = []
    for word in name.split():
        if word == "수도권":
            groups.extend([p] for p in CAPITAL_AREA)
            continue
        word = _SPHERE.sub("", word)
        if not groups or word in _PROVINCES:
            groups.append([word])
        else:
            groups[-1].append(word)
    return [g for g in (_strip_vague(" ".join(t)) for t in groups) if g]


def split_regions(text: str) -> list[str]:
    parts: list[str] = []
    first_tokens: list[str] = []
    for raw in _SPLIT.split(text.strip()):
        for name in _by_province(_strip_vague(raw)):
            tokens = name.split()
            if not first_tokens:
                first_tokens = tokens
            elif len(tokens) == 1 and len(first_tokens) > 1 and name not in _PROVINCES:
                name = " ".join([*first_tokens[:-1], name])  # "남양주시" → "경기도 남양주시"
            if name not in parts:
                parts.append(name)
    return parts[:MAX_REGIONS]


# 행정 단위 끝말(사용자는 "구리", LLM은 "구리시"처럼 붙여 낼 수 있다)
_UNIT = re.compile(r"(특별자치시|특별자치도|특별시|광역시|시|군|구|동|읍|면|도)$")


def region_grounded(region_name: str, text: str) -> bool:
    """LLM이 읽은 지역 이름이 사용자 글에 실제로 있는가(단위 끝말·띄어쓰기는 무시). 낱말마다 확인한다.

    가벼운 모델이 글자를 틀리게 내는 경우('노원구'→'노왼그', '경기도'→'경긵도', 2026-11-25 평가)를 잡아
    더 정확한 모델로 다시 읽게 하는 데 쓴다(값을 원문과 대조해 검증하는 현업 관행)."""
    flat = re.sub(r"\s+", "", text)
    for token in region_name.replace(",", " ").split():
        base = _UNIT.sub("", token) or token
        if base not in flat:
            return False
    return True
