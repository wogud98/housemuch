"""Sentry 오류 추적 설정.

Sentry는 국외 서비스이므로 개인정보가 넘어가지 않게 한다. (ADR-0007, spec 7절)
- data_collection: 사용자 정보·요청 본문·DB 쿼리 값·지역 변수 값을 수집하지 않는다.
  (지역 변수에는 챗봇에 입력된 소득·자산 숫자가 들어 있을 수 있다)
- before_send: 그래도 남은 요청 본문, 쿠키, 쿼리 문자열, 헤더를 지우고 보낸다(이중 안전장치).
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
    if settings.sentry_dsn is None or not settings.sentry_dsn.get_secret_value().strip():
        return
    sentry_sdk.init(
        dsn=settings.sentry_dsn.get_secret_value(),
        environment=settings.env.value,
        # sentry-sdk 2.75부터 send_default_pii 대신 data_collection으로 항목별로 정한다.
        data_collection={
            "user_info": False,
            "http_bodies": [],
            "database_query_data": False,
            "stack_frame_variables": False,
        },
        before_send=scrub_event,  # type: ignore[arg-type]
        traces_sample_rate=0.0,  # 성능 추적은 무료 한도를 아끼려고 끈다.
    )
