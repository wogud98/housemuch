"""상담 질문 수 묶음(순수 함수): 한 질문을 어느 카운터들에 세는지.

1인 한도(계정·기기·IP)는 한국 시간 3시간 구간(00·03·06…시)마다 새로 센다(사용자 결정 2026-11-26: 3시간마다 10회).
서비스 전체 상한은 비용 폭주 방지용이라 하루 단위로 센다.

한 사람이 계정을 여러 개(Google·카카오) 만들어 하루 한도를 늘려 쓰지 못하게, 계정과 함께 기기(브라우저 쿠키)·IP를
합쳐 센다. 하나라도 다 차면 거절한다(사용자 결정 2026-11-25). 서비스 전체 하루 상한은 비용 폭주를 막는 마지막 장치다.
IP는 그대로 남기지 않고 비밀값을 섞은 해시(HMAC-SHA256 앞 32자)로만 카운터 이름에 쓴다.
"""

import hashlib
import hmac
from dataclasses import dataclass
from datetime import datetime, timedelta


@dataclass(frozen=True)
class Counter:
    key: str
    limit: int
    kind: str  # account | device | ip | all


@dataclass(frozen=True)
class Limits:
    account: int
    device: int
    ip: int
    total: int  # 서비스 전체


def ip_hash(ip: str, secret: str) -> str:
    return hmac.new(secret.encode(), ip.encode(), hashlib.sha256).hexdigest()[:32]


def window_start(now: datetime, hours: int) -> datetime:
    """now가 든 구간의 시작(now와 같은 시간대). 구간은 자정부터 hours시간씩."""
    return now.replace(hour=now.hour // hours * hours, minute=0, second=0, microsecond=0)


def window_reset(now: datetime, hours: int) -> datetime:
    """다음 구간 시작 = 질문 수가 다시 채워지는 때."""
    return window_start(now, hours) + timedelta(hours=hours)


def counters(
    now: datetime,
    limits: Limits,
    *,
    window_hours: int = 3,
    account: str,
    device: str | None = None,
    ip: str | None = None,
    secret: str = "",
) -> list[Counter]:
    w = window_start(now, window_hours).strftime("%Y-%m-%dT%H")
    out = [Counter(f"chat:quota:{account}:{w}", limits.account, "account")]
    if device:
        out.append(Counter(f"chat:quota:device:{device}:{w}", limits.device, "device"))
    if ip:
        out.append(Counter(f"chat:quota:ip:{ip_hash(ip, secret)}:{w}", limits.ip, "ip"))
    out.append(Counter(f"chat:quota:all:{now.date().isoformat()}", limits.total, "all"))
    return out
