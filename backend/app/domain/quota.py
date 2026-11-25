"""상담 질문 수 묶음(순수 함수): 한 질문을 어느 카운터들에 세는지.

한 사람이 계정을 여러 개(Google·카카오) 만들어 하루 한도를 늘려 쓰지 못하게, 계정과 함께 기기(브라우저 쿠키)·IP를
합쳐 센다. 하나라도 다 차면 거절한다(사용자 결정 2026-11-25). 서비스 전체 하루 상한은 비용 폭주를 막는 마지막 장치다.
IP는 그대로 남기지 않고 비밀값을 섞은 해시(HMAC-SHA256 앞 32자)로만 카운터 이름에 쓴다.
"""

import hashlib
import hmac
from dataclasses import dataclass
from datetime import date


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


def counters(
    day: date,
    limits: Limits,
    *,
    account: str,
    device: str | None = None,
    ip: str | None = None,
    secret: str = "",
) -> list[Counter]:
    d = day.isoformat()
    out = [Counter(f"chat:quota:{account}:{d}", limits.account, "account")]
    if device:
        out.append(Counter(f"chat:quota:device:{device}:{d}", limits.device, "device"))
    if ip:
        out.append(Counter(f"chat:quota:ip:{ip_hash(ip, secret)}:{d}", limits.ip, "ip"))
    out.append(Counter(f"chat:quota:all:{d}", limits.total, "all"))
    return out
