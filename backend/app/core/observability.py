"""Sentry 오류 추적 설정.

Sentry는 국외 서비스이므로 개인정보가 넘어가지 않게 한다. (ADR-0007, spec 7절)
- send_default_pii=False: IP, 쿠키, 사용자 정보를 자동으로 보내지 않는다.
- before_send: 요청 본문(챗봇 입력 등), 쿠키, 쿼리 문자열을 지우고 보낸다.
"""

from typing import Any

import sentry_sdk

from app.core.config import Settings

# 이벤트의 request 영역에서 지울 키. 요청 본문(data)에 소득·자산 같은 입력이 들어 있을 수 있다.
_SENSITIVE_REQUEST_KEYS = ("data", "cookies", "query_string", "headers")


def scrub_event(event: dict[str, Any], hint: dict[str, Any] | None = None) -> dict[str, Any]:
    """Sentry로 보내기 직전에 호출된다. 민감한 요청 정보를 지운 이벤트를 돌려준다."""
    request = event.get("request")
    if isinstance(request, dict):
        for key in _SENSITIVE_REQUEST_KEYS:
            request.pop(key, None)
    return event


def init_sentry(settings: Settings) -> None:
    """DSN이 설정된 경우에만 Sentry를 켠다. 로컬 개발에서는 보통 꺼져 있다."""
    if settings.sentry_dsn is None:
        return
    sentry_sdk.init(
        dsn=settings.sentry_dsn.get_secret_value(),
        environment=settings.env.value,
        send_default_pii=False,
        before_send=scrub_event,  # type: ignore[arg-type]
        traces_sample_rate=0.0,  # 성능 추적은 무료 한도를 아끼려고 끈다.
    )
