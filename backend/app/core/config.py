"""애플리케이션 설정.

모든 설정은 환경변수(또는 로컬 개발용 `.env`)에서 읽는다. 코드에 비밀값을 쓰지 않는다.
운영 환경에서는 서버가 시작할 때 SSM Parameter Store 값을 환경변수로 넣어 준다. (ADR-0001)
"""

from enum import StrEnum
from functools import lru_cache
from typing import Self

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Environment(StrEnum):
    DEVELOPMENT = "development"
    TEST = "test"
    PRODUCTION = "production"


class LlmTier(StrEnum):
    # free: Gemini 무료 등급. 입력이 Google 제품 개선에 쓰일 수 있으므로 가짜 데이터로만 테스트한다.
    # paid: 결제 계정이 연결된 유료 등급. 공개 배포에서는 반드시 이 값이어야 한다. (ADR-0005)
    FREE = "free"
    PAID = "paid"


class Settings(BaseSettings):
    # 환경변수 이름은 필드 이름의 대문자다. 예: env → ENV, database_url → DATABASE_URL
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    def ip_secret(self) -> str:
        """IP를 해시할 때 섞는 비밀값(운영은 SSM QUOTA_HASH_SECRET, 없으면 개발용 고정값)."""
        return self.quota_hash_secret.get_secret_value() if self.quota_hash_secret else "dev"

    env: Environment = Environment.DEVELOPMENT
    llm_tier: LlmTier = LlmTier.FREE

    # 기본값은 로컬 docker compose 기준이다. 운영에서는 환경변수로 덮어쓴다.
    database_url: str = "postgresql+asyncpg://housemuch:housemuch@localhost:5432/housemuch"
    redis_url: str = "redis://localhost:6379/0"
    # 브라우저에서 API를 부를 수 있는 프론트엔드 주소. 운영에서는 실제 도메인만 넣는다.
    cors_origins: list[str] = ["http://localhost:3000"]

    # SecretStr: print나 로그에 찍혀도 값이 '**********'로 가려진다.
    gemini_api_key: SecretStr | None = None
    # 공공데이터포털 인증키(Decoding 키). 계정당 하나이고 실거래가 API 4개에 같이 쓴다.
    # Encoding 키를 넣으면 httpx가 한 번 더 인코딩해서 인증 오류가 난다.
    data_go_kr_service_key: SecretStr | None = None
    # 브이월드 오픈API 인증키. 행정구역 경계(지도 색칠용)를 받는 데 쓴다(T-005).
    vworld_api_key: SecretStr | None = None
    # 어린이집정보공개포털(info.childcare.go.kr) Open API 인증키: 생활 시설 "어린이집"(2026-11-26 준비, 수집 기능은 다음 작업)
    childcare_api_key: SecretStr | None = None
    # 유치원알리미(e-childschoolinfo.moe.go.kr) Open API 인증키: 생활 시설 "유치원"(같은 날 준비)
    kindergarten_api_key: SecretStr | None = None
    # 의견 보내기(사용자 요청 2026-11-26): 받은 의견을 운영자 메일로 보낸다. 표준 SMTP(Gmail 앱 비밀번호·AWS SES SMTP 모두 가능).
    # 받는 주소·SMTP 계정은 비밀값(운영 SSM)이고 저장소에 넣지 않는다. 비어 있으면 DB에만 저장한다(나중에 다시 보낼 수 있음)
    feedback_to_email: SecretStr | None = None
    # 상담 설문의 자산·소득을 암호화하는 키(Fernet, urlsafe base64 32바이트). 없으면 금액 저장만 막는다(서버는 정상)
    profile_enc_key: SecretStr | None = None
    feedback_from_email: str | None = None  # 보내는 주소(SMTP 계정이 보낼 수 있는 주소)
    smtp_host: str | None = None  # 예: smtp.gmail.com, email-smtp.ap-northeast-2.amazonaws.com
    smtp_port: int = 587  # STARTTLS
    smtp_user: SecretStr | None = None
    smtp_password: SecretStr | None = None
    feedback_total_daily_limit: int = 200  # 서비스 전체 하루 의견 수(스팸·메일 폭주 방지)
    # 한국은행 경제통계(ECOS) 오픈API 인증키. 대출 계산기 기본 금리(예금은행 주담대 평균 금리)를 받는 데 쓴다.
    ecos_api_key: SecretStr | None = None
    # 상담 챗봇: 채팅 모델(무료 등급에서 새 사용자에게 열린 Flash 계열), 하루 질문 수(로그인 계정 기준, 5회 — 사용자 결정 2026-11-25)
    # 앞 모델이 몰리면(503) 다음 모델로 넘어간다(무료 등급은 자주 몰림, 2026-11-23 실측)
    gemini_chat_models: list[str] = [
        "gemini-flash-latest",
        "gemini-3-flash-preview",
        "gemini-flash-lite-latest",
    ]
    # 1인 질문 수: 한국 시간 3시간 구간(00·03·06…시)마다 이만큼(사용자 결정 2026-11-26: 3시간마다 10회).
    # 이름의 daily는 예전 이름(운영 SSM 키와 맞추려고 유지), 실제 단위는 chat_quota_window_hours
    chat_daily_limit: int = 10
    chat_quota_window_hours: int = 3  # 24의 약수만(구간이 자정에 맞게, 아래 검사)
    # 한 사람이 계정을 여러 개 만들어 한도를 늘리지 못하게 기기(브라우저)·IP 단위로도 센다(domain/quota.py, 같은 구간)
    chat_device_daily_limit: int = 10
    chat_ip_daily_limit: int = 20  # 가족·회사처럼 IP를 같이 쓰는 경우를 생각해 1명 한도의 2배
    # 서비스 전체 하루 상한(비용 폭주 방지). 1인 한도와 함께 2배(2026-11-26): 질문당 약 2원이면 최대 월 약 1만 6천 원
    chat_total_daily_limit: int = 260
    # IP를 해시할 때 섞는 비밀값(운영은 SSM QUOTA_HASH_SECRET). 없으면 고정 개발용 값
    quota_hash_secret: SecretStr | None = None
    # (값을 꺼내는 곳은 ip_secret() 한 곳 — 상담 질문 수·의견 하루 횟수가 함께 쓴다)
    # 질문 이해(분류)는 가볍고 빠른 모델 먼저(0.9초, 2026-11-25 운영 실측: flash 3.1초와 같은 결과)
    gemini_classify_models: list[str] = ["gemini-flash-lite-latest", "gemini-flash-latest"]
    # 모델의 "생각" 단계. 기본값(켜짐)은 출력 토큰의 80~95%가 생각이라 답변 7~28초 → low로 2~3초(같은 실측)
    gemini_thinking_level: str = "low"
    # 답변 쓰기만 다른 생각 단계(비교 평가용, 비우면 위와 같음). high면 chat_max_output_tokens도 함께 올린다
    gemini_write_thinking_level: str | None = None
    # 답변 길이 상한(한국어 대략 600~800자). 생각 토큰도 이 상한에 들어간다: 생각을 high로 올리면 생각이
    # 1,400~1,700토큰을 써서 답변이 중간에 잘린다(2026-11-25 비교에서 5개 중 3개 잘림). 올릴 땐 상한도 함께 올린다
    chat_max_output_tokens: int = 900
    # 로그인(ADR-0006): Google·카카오 OAuth. 콜백 주소는 이 API의 /auth/{google|kakao}/callback
    # (쿠키가 화면과 같은 사이트로 전달되도록 로컬은 localhost로 통일한다. 127.0.0.1과 localhost는 다른 사이트다)
    auth_public_base_url: str = "http://localhost:8000"
    auth_frontend_url: str = "http://localhost:3000"
    google_oauth_client_id: str | None = None
    google_oauth_client_secret: SecretStr | None = None
    kakao_rest_api_key: str | None = None  # 카카오 앱의 REST API 키(= client_id)
    kakao_client_secret: SecretStr | None = None
    sentry_dsn: SecretStr | None = None
    # 요청 횟수 제한에서 진짜 접속 IP를 X-Forwarded-For 오른쪽 몇 번째에서 읽을지(domain/rate_limit.py).
    # 0 = 바로 앞 연결(로컬). 운영은 CloudFront → Caddy 두 단계라 2(SSM FORWARDED_CLIENT_HOPS)
    forwarded_client_hops: int = 0
    # 요청 횟수 제한을 켤지. 비우면 운영(ENV=production)에서만 켠다(로컬·테스트는 진짜 Redis 카운터가 쌓이지 않게)
    rate_limit_enabled: bool | None = None

    @property
    def rate_limit_on(self) -> bool:
        if self.rate_limit_enabled is None:
            return self.env is Environment.PRODUCTION
        return self.rate_limit_enabled

    @model_validator(mode="after")
    def _window_divides_day(self) -> "Settings":
        if self.chat_quota_window_hours not in (1, 2, 3, 4, 6, 8, 12, 24):
            raise ValueError("CHAT_QUOTA_WINDOW_HOURS는 24의 약수(1·2·3·4·6·8·12·24)여야 합니다")
        return self

    @model_validator(mode="after")
    def _forbid_free_llm_in_production(self) -> Self:
        """운영 환경에서 무료 LLM 등급을 쓰면 시작 자체를 막는다.

        무료 등급으로 공개 배포하면 실제 사용자의 소득·자산 입력이 Google 검토자에게 노출될 수 있다.
        실수를 문서가 아니라 코드로 막기 위한 안전장치다. (ADR-0005)
        """
        if self.env is Environment.PRODUCTION and self.llm_tier is not LlmTier.PAID:
            raise ValueError("ENV=production 에서는 LLM_TIER=paid 여야 합니다 (ADR-0005).")
        return self

    @model_validator(mode="after")
    def _require_real_client_ip_settings_in_production(self) -> Self:
        """운영에서는 진짜 접속 IP 계산(FORWARDED_CLIENT_HOPS ≥ 1)과 IP 해시 비밀값(QUOTA_HASH_SECRET)이 꼭 있어야 한다.

        없으면 모든 사용자가 CloudFront·Caddy 주소 하나로 묶여 요청 제한·질문 수가 함께 소진되고, IP 해시는 누구나 아는
        개발용 값으로 만들어진다. 배포 절차에서 빠뜨려도 서버가 시작하지 않게 코드로 막는다(2026-11-27 공통 영역 검토).
        """
        if self.env is not Environment.PRODUCTION:
            return self
        if self.forwarded_client_hops < 1:
            raise ValueError(
                "ENV=production 에서는 FORWARDED_CLIENT_HOPS가 1 이상이어야 합니다(운영 2, docs/runbook.md)."
            )
        if self.quota_hash_secret is None or not self.quota_hash_secret.get_secret_value().strip():
            raise ValueError(
                "ENV=production 에서는 QUOTA_HASH_SECRET이 필요합니다(docs/runbook.md)."
            )
        return self


@lru_cache
def get_settings() -> Settings:
    """설정 객체를 한 번만 만들어 재사용한다. 테스트에서는 Settings(...)를 직접 만들어 쓴다."""
    return Settings()
