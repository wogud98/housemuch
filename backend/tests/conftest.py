"""모든 테스트에 공통으로 적용되는 설정."""

import pytest


@pytest.fixture(autouse=True)
def _no_real_external_services(monkeypatch: pytest.MonkeyPatch) -> None:
    """테스트가 backend/.env의 실제 외부 서비스 설정을 쓰지 않게 한다.

    환경변수는 .env 값보다 우선한다. 빈 값이면 Sentry는 켜지지 않는다.
    """
    monkeypatch.setenv("SENTRY_DSN", "")
