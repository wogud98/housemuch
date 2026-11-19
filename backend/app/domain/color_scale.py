"""지도 색 단계 계산 (ADR-0003: 분위수 7단계).

분위수로 나누면 각 색에 지역 수가 비슷하게 들어간다. 값을 같은 간격으로 나누면 서울 강남처럼 아주 비싼
몇 곳 때문에 대부분 지역이 한두 색에 몰린다.

breaks는 경계값 (classes - 1)개다. 값 v의 단계 = breaks 중 v보다 작거나 같은 경계의 개수.
  breaks = [b1, b2, ..., b6]
  v < b1 → 0단계(가장 옅은 색), b1 ≤ v < b2 → 1단계, ..., v ≥ b6 → 6단계(가장 진한 색)
"""

import statistics
from collections.abc import Sequence

DEFAULT_CLASSES = 7


def quantile_breaks(values: Sequence[float], classes: int = DEFAULT_CLASSES) -> list[int]:
    """값 목록을 classes개 단계로 나누는 경계값(원 단위 정수)을 돌려준다.

    값이 단계 수보다 적거나 모두 같으면 의미 있게 나눌 수 없으므로 빈 목록을 돌려준다
    (이때 화면은 모든 지역을 같은 색으로 칠한다).
    """
    if classes < 2:
        raise ValueError("단계는 2개 이상이어야 합니다.")
    clean = sorted(v for v in values if v is not None)
    if len(clean) < classes or clean[0] == clean[-1]:
        return []
    # method="inclusive": 최솟값·최댓값을 0%·100%로 보는 방식(엑셀 PERCENTILE.INC와 같다).
    cuts = statistics.quantiles(clean, n=classes, method="inclusive")
    # 같은 값이 많으면 경계가 겹칠 수 있다. 겹치는 경계는 하나로 합친다.
    return sorted({round(c) for c in cuts})


def class_of(value: float, breaks: Sequence[int]) -> int:
    """값이 몇 번째 단계(0부터)인지. 화면 코드와 같은 규칙을 테스트하려고 둔다."""
    return sum(1 for b in breaks if value >= b)
