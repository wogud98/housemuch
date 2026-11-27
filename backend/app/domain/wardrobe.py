"""재리 옷장(모자) 규칙(순수 함수, specs/002 Q4·Q4-2·Q7, 사용자 결정 2026-11-27).

- 기본 재리는 모자 없음(basic). 수박(melon)은 첫 로그인 보상(특수 상자, 계정마다 한 번)이라 뽑기에 들지 않는다.
- 뽑기 모자 7종, 등급: 길냥이급(캡·선바이저), 집냥이급(토끼·산타·페도라), 묘신급(마녀·악마).
- 베타: 중복 없음(아직 없는 모자 중에서만). 첫 상자는 반드시 당첨: 등급 가중치 40·30·10을 합 100으로 나눠 씀.
  두 번째 상자부터: 길냥이 40% · 집냥이 30% · 묘신 10% · 꽝 20%. 다 모은 등급이 생기면 꽝 20%는 그대로,
  당첨 몫 80%를 남은 모자가 있는 등급끼리 원래 가중치 비율로 나눈다. 등급 안에서는 남은 모자끼리 같은 확률.
- 하루(한국 날짜) 3번, 직전에 연 뒤 10분 안에는 열 수 없다. 무엇이 나올지는 서버가 정한다.
"""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from enum import StrEnum


class Tier(StrEnum):
    STRAY = "stray"  # 길냥이급(흰 바탕)
    HOUSE = "house"  # 집냥이급(보라 바탕)
    DIVINE = "divine"  # 묘신급(황금 바탕, 반짝임)


DRAW_HATS: dict[str, Tier] = {
    "cap": Tier.STRAY,
    "sunvisor": Tier.STRAY,
    "rabbit": Tier.HOUSE,
    "santa": Tier.HOUSE,
    "fedora": Tier.HOUSE,
    "witch": Tier.DIVINE,
    "devil": Tier.DIVINE,
}
WELCOME_HAT = "melon"  # 첫 로그인 보상
ALL_HATS = [WELCOME_HAT, *DRAW_HATS]  # 옷장에 보이는 순서
TIER_WEIGHT = {Tier.STRAY: 40, Tier.HOUSE: 30, Tier.DIVINE: 10}
MISS = 0.2  # 두 번째 상자부터 꽝
DAILY_OPENS = 3
COOLDOWN = timedelta(minutes=10)


def odds(owned: set[str], *, first: bool) -> dict[str, float]:
    """등급별 확률(+ "miss" 꽝). 모두 모았으면 빈 사전(상자가 나오지 않음)."""
    left = [t for t in Tier if any(k not in owned for k, tier in DRAW_HATS.items() if tier is t)]
    if not left:
        return {}
    win = 1.0 if first else 1.0 - MISS
    total = sum(TIER_WEIGHT[t] for t in left)
    out = {str(t): win * TIER_WEIGHT[t] / total for t in left}
    if not first:
        out["miss"] = MISS
    return out


def draw(owned: set[str], *, first: bool, r_tier: float, r_hat: float) -> str | None:
    """상자 하나 열기: r_tier·r_hat은 [0, 1) 난수(서버가 만든다). 꽝이면 None."""
    chances = odds(owned, first=first)
    acc = 0.0
    picked: str | None = None
    for key, p in chances.items():
        acc += p
        if r_tier < acc:
            picked = key
            break
    else:
        picked = next(iter(chances)) if chances else None  # 부동소수 끝자리 오차
    if picked is None or picked == "miss":
        return None
    hats = [k for k, t in DRAW_HATS.items() if str(t) == picked and k not in owned]
    return hats[min(int(r_hat * len(hats)), len(hats) - 1)]


@dataclass(frozen=True)
class OpenState:
    opens_left: int
    next_open_at: datetime | None  # 10분 대기 중이면 열 수 있는 때


def open_state(
    opens_day: date | None,
    opens_today: int,
    last_open_at: datetime | None,
    now: datetime,
    today: date,
) -> OpenState:
    """오늘 남은 횟수(한국 날짜가 바뀌면 다시 3번)와 대기."""
    used = opens_today if opens_day == today else 0
    wait_until = last_open_at + COOLDOWN if last_open_at else None
    return OpenState(
        opens_left=max(DAILY_OPENS - used, 0),
        next_open_at=wait_until if wait_until and wait_until > now else None,
    )
