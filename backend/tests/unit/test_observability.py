"""Sentry로 개인정보가 넘어가지 않는지 테스트 (ADR-0007)."""

import pytest

from app.core.observability import scrub_event


def test_request_body_cookies_and_query_are_removed() -> None:
    event = {
        "request": {
            "url": "https://api.example.com/chat",
            "method": "POST",
            "data": {"message": "연소득 5천만 원, 자산 2억"},
            "cookies": {"session": "abc"},
            "query_string": "q=secret",
            "headers": {"Authorization": "Bearer x"},
        }
    }

    scrubbed = scrub_event(event)

    assert scrubbed["request"] == {"url": "https://api.example.com/chat", "method": "POST"}


def test_event_without_request_is_unchanged() -> None:
    event = {"message": "boom"}
    assert scrub_event(event) == {"message": "boom"}


def test_init_sentry_disables_pii_collection(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core import observability
    from app.core.config import Settings

    captured: dict[str, object] = {}
    monkeypatch.setattr("sentry_sdk.init", lambda **kw: captured.update(kw))

    observability.init_sentry(Settings(sentry_dsn="https://public@example.ingest.sentry.io/1"))

    collection = captured["data_collection"]
    assert isinstance(collection, dict)
    assert collection["user_info"] is False
    assert collection["http_bodies"] == []
    assert collection["stack_frame_variables"] is False  # 지역 변수(소득·자산 값 등) 수집 금지
    assert captured["before_send"] is observability.scrub_event


def test_empty_dsn_does_not_start_sentry(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core import observability
    from app.core.config import Settings

    calls: list[object] = []
    monkeypatch.setattr("sentry_sdk.init", lambda **kw: calls.append(kw))
    observability.init_sentry(Settings(sentry_dsn=""))
    assert calls == []
