"""지역 시세 집계 규칙 (spec 5절, ADR-0002).

입력: 정제된 거래 목록. 출력: 지역·주택 유형·기준 월마다 대표 시세 1건.

규칙
1. 해제(취소)된 거래는 뺀다.
2. 대표값은 중위값이다. 평균은 아주 비싼 거래 몇 건에 끌려가므로 쓰지 않는다.
   - 아파트·오피스텔·연립다세대: ㎡당 가격(거래가 ÷ 전용면적)의 중위값
   - 단독·다가구: 전용면적이 없으므로 거래가 자체의 중위값 (사용자 결정, 2026-11-18)
   - 모든 유형에서 거래가 중위값(median_price_krw)도 함께 남긴다.
3. 기간은 최근 3개월부터 본다. 거래가 MIN_TRADES 미만이면 6개월, 12개월로 늘린다.
   12개월로도 모자라면 "데이터 부족"으로 표시하고 대표값을 비운다(지도에서 색을 칠하지 않음).
4. 변동계수(표준편차 ÷ 평균)가 HIGH_DISPERSION_CV 이상이면 "가격 차이가 큰 지역"으로 보고
   화면에 최고·최저 거래를 함께 보여 준다. 대표값과 같은 기준(㎡당 가격 또는 거래가)으로 잰다.

MIN_TRADES와 HIGH_DISPERSION_CV는 임시값이다. 실제 데이터 분포를 보고 정한 뒤 ADR-0002에 적는다.
"""

import statistics
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date

from app.domain.housing import STAT_LEVELS, HousingType, RegionLevel, region_code_at

MIN_TRADES = 5  # 임시값 (T-004에서 확정)
HIGH_DISPERSION_CV = 0.35  # 임시값 (T-004에서 확정)
PERIOD_STEPS_MONTHS = (3, 6, 12)


@dataclass(frozen=True, slots=True)
class TradeForStats:
    """집계에 필요한 거래 정보만 담은 값 객체. DB 모델과 분리해 domain을 순수하게 유지한다."""

    region_code: str  # 법정동 10자리
    housing_type: HousingType
    deal_date: date
    price_krw: int
    area_m2: (
        float | None
    )  # 전용면적(㎡). 단독·다가구는 None. 계산에는 실수로만 써서 읽을 때 바꾼다(메모리)
    canceled: bool

    @property
    def price_per_m2(self) -> float | None:
        if self.area_m2 is None:
            return None
        return self.price_krw / self.area_m2


@dataclass(frozen=True)
class RegionStat:
    region_code: str
    level: RegionLevel
    housing_type: HousingType
    base_ym: str  # "YYYYMM": 이 달을 마지막 달로 하는 기간
    period_months: int  # 실제로 쓴 기간(3·6·12). 데이터 부족이면 12
    n: int  # 기간 안의 유효 거래 수
    median_price_krw: int | None  # 거래가 중위값(원). 데이터 부족이면 None
    median_per_m2: int | None  # ㎡당 중위가(원/㎡). 단독·다가구이거나 데이터 부족이면 None
    cv: float | None  # 변동계수
    min_price_krw: int | None
    max_price_krw: int | None

    @property
    def is_sufficient(self) -> bool:
        return self.median_price_krw is not None

    @property
    def is_high_dispersion(self) -> bool:
        return self.cv is not None and self.cv >= HIGH_DISPERSION_CV


def month_index(d: date) -> int:
    """월을 정수 하나로 바꿔 기간 비교를 단순하게 한다. 2026-11 → 2026*12 + 10."""
    return d.year * 12 + (d.month - 1)


def parse_base_ym(base_ym: str) -> int:
    if len(base_ym) != 6 or not base_ym.isdigit():
        raise ValueError(f"기준 월은 YYYYMM 형식이어야 합니다: {base_ym!r}")
    year, month = int(base_ym[:4]), int(base_ym[4:])
    if not 1 <= month <= 12:
        raise ValueError(f"월이 올바르지 않습니다: {base_ym!r}")
    return year * 12 + (month - 1)


def _cv(values: list[float]) -> float:
    mean = statistics.fmean(values)
    return round(statistics.pstdev(values) / mean, 4) if mean > 0 else 0.0


def summarize(
    trades: list[TradeForStats],
    *,
    region_code: str,
    level: RegionLevel,
    housing_type: HousingType,
    base_ym: str,
) -> RegionStat:
    """한 지역·한 주택 유형의 거래 목록으로 대표 시세 1건을 만든다."""
    end = parse_base_ym(base_ym)
    valid = [t for t in trades if not t.canceled]

    chosen: list[TradeForStats] = []
    period = PERIOD_STEPS_MONTHS[-1]
    for months in PERIOD_STEPS_MONTHS:
        start = end - months + 1
        in_window = [t for t in valid if start <= month_index(t.deal_date) <= end]
        chosen, period = in_window, months
        if len(in_window) >= MIN_TRADES:
            break

    if len(chosen) < MIN_TRADES:
        return RegionStat(
            region_code, level, housing_type, base_ym, period, len(chosen),
            None, None, None, None, None,
        )  # fmt: skip

    prices = [t.price_krw for t in chosen]
    per_m2 = [p for t in chosen if (p := t.price_per_m2) is not None]
    # 면적이 모든 거래에 있을 때만 ㎡당 가격을 쓴다(단독·다가구는 면적이 없다).
    use_per_m2 = len(per_m2) == len(chosen)
    return RegionStat(
        region_code=region_code,
        level=level,
        housing_type=housing_type,
        base_ym=base_ym,
        period_months=period,
        n=len(chosen),
        median_price_krw=round(statistics.median(prices)),
        median_per_m2=round(statistics.median(per_m2)) if use_per_m2 else None,
        cv=_cv(per_m2) if use_per_m2 else _cv([float(p) for p in prices]),
        min_price_krw=min(prices),
        max_price_krw=max(prices),
    )


def summarize_all_levels(trades: Iterable[TradeForStats], *, base_ym: str) -> list[RegionStat]:
    """거래를 시·도, 시·군·구, 읍·면·동 단위로 묶어 각각 집계한다. 지도의 세 단계에 그대로 쓰인다.

    리 단위 거래는 읍·면 단위로 합쳐진다(region_code_at이 리 자리를 00으로 바꾼다).
    """
    groups: dict[tuple[str, RegionLevel, HousingType], list[TradeForStats]] = defaultdict(list)
    for t in trades:
        for level in STAT_LEVELS:
            groups[(region_code_at(t.region_code, level), level, t.housing_type)].append(t)

    return [
        summarize(group, region_code=code, level=level, housing_type=htype, base_ym=base_ym)
        for (code, level, htype), group in sorted(groups.items())
    ]


def current_ym(today: date) -> str:
    return f"{today.year:04d}{today.month:02d}"


def default_base_ym(available: Sequence[str], today: date) -> str | None:
    """기준 월을 지정하지 않았을 때 쓸 달: 이번 달보다 이전인 가장 최근 달 (사용자 결정, 2026-11-19).

    실거래 신고 기한(계약 후 30일) 때문에 이번 달은 거래가 덜 들어와 있어 값이 불안정하다.
    이전 달이 하나도 없으면(데이터를 막 채운 경우) 있는 달 중 가장 최근 달을 쓴다.
    """
    if not available:
        return None
    this_month = current_ym(today)
    past = [ym for ym in available if ym < this_month]
    return max(past) if past else max(available)
