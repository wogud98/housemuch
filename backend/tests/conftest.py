"""모든 테스트에 공통으로 적용되는 설정."""

from collections.abc import Iterator

import pytest

from app.core.config import get_settings


@pytest.fixture(autouse=True)
def _no_real_external_services(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """테스트가 backend/.env의 실제 외부 서비스 설정을 쓰지 않게 한다.

    환경변수는 .env 값보다 우선한다. 빈 값이면 Sentry는 켜지지 않는다.
    """
    monkeypatch.setenv("SENTRY_DSN", "")
    monkeypatch.setenv("ECOS_API_KEY", "")  # 한국은행 API를 실제로 부르지 않게(기본 금리는 임시값)
    # 설정은 한 번 읽어 저장해 두므로(get_settings) 테스트 전에 읽힌 실제 .env 값이 남지 않게 비운다
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()
