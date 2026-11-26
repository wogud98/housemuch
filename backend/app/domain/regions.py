"""실거래 응답의 "시·군·구 코드 + 동 이름"을 10자리 법정동 코드로 바꾸는 색인.

실거래 응답에는 법정동 코드가 없고 `sggCd`(5자리)와 `umdNm`(동 이름)만 온다(ADR-0002).
- 동 지역: umdNm = "봉명동"
- 군 지역: umdNm = "옥천읍 서정리" (읍·면 + 리)
법정동 목록의 전체 주소("대전광역시 유성구 봉명동")에서 시·군·구 부분을 뺀 나머지("봉명동")를
umdNm과 맞춰 코드를 찾는다.
"""

import re
from collections.abc import Iterable
from dataclasses import dataclass

from app.domain.housing import RegionLevel, level_of

_PAREN = re.compile(r"\s*\([^)]*\)")


@dataclass(frozen=True)
class RegionRow:
    code: str  # 10자리
    full_name: str  # 예: "대전광역시 유성구 봉명동"


class RegionIndex:
    def __init__(self, rows: Iterable[RegionRow]) -> None:
        rows = list(rows)
        sigungu_names = {
            r.code[:5]: r.full_name for r in rows if level_of(r.code) is RegionLevel.SIGUNGU
        }
        self._by_key: dict[tuple[str, str], str] = {}
        for r in rows:
            if level_of(r.code) not in (RegionLevel.DONG, RegionLevel.RI):
                continue
            prefix = sigungu_names.get(r.code[:5])
            if prefix is None or not r.full_name.startswith(prefix + " "):
                continue
            suffix = r.full_name[len(prefix) + 1 :]
            self._by_key[(r.code[:5], _normalize(suffix))] = r.code

    def __len__(self) -> int:
        return len(self._by_key)

    def resolve(self, sigungu_code: str, umd_name: str) -> str | None:
        """('30200', '봉명동') → '3020011100'. 찾지 못하면 None(호출한 쪽이 건수를 세고 기록한다)."""
        return self._by_key.get((sigungu_code.strip(), _normalize(umd_name)))


def _normalize(name: str) -> str:
    # 공백이 여러 칸이거나 앞뒤에 붙어 오는 경우를 맞춘다.
    # 같은 이름의 리를 구분하려고 한자를 괄호로 덧붙여 오는 경우가 있다(실제 응답: "진량읍 평사리 (平沙)").
    # 법정동 목록에는 괄호가 없으므로 떼고 맞춘다.
    return " ".join(_PAREN.sub(" ", name).split())


def dong_label(full_name: str) -> str:
    """지도에 띄울 동 이름: 바로 위 단계(구·시·군) + 동(사용자 결정 2026-11-26, "○○구 ○○동").

    "서울특별시 서초구 잠원동" → "서초구 잠원동", "경기도 수원시 장안구 파장동" → "장안구 파장동",
    시·군·구가 없는 세종은 "세종특별자치시 조치원읍" 그대로.
    """
    parts = full_name.split()
    return " ".join(parts[-2:]) if len(parts) >= 2 else full_name
