"""Sentry로 개인정보가 넘어가지 않는지 테스트 (ADR-0007)."""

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
