# ADR-0007: 백엔드 기술 스택과 코드 구조

- 상태: accepted
- 날짜: 2026-11-18
- 결정한 사람: 사용자 + Claude
- 관련: ADR-0001(배포), ADR-0004(챗봇), ADR-0005(LLM), ADR-0006(인증), docs/architecture.md

## 배경
- 백엔드는 Python이고, 서버는 소형 1대(Docker Compose)다.
- 하는 일: 공공 API 수집·집계, PostGIS 공간 질의, pgvector 검색, LLM 챗봇, 소셜 로그인.
- 포트폴리오 목적상 백엔드 설계와 AI 통합 역량을 보여 줘야 한다. 동시에 메모리와 비용 제약을 지켜야 한다.

## 결정
### 기본
- Python 3.13, 패키지 관리는 uv(lockfile 커밋), lint·포맷은 ruff, 타입 검사는 mypy.
- 웹: FastAPI + Uvicorn, 처음부터 끝까지 async.
- 검증·설정: Pydantic, pydantic-settings. 외부 API는 HTTPX(async).
- DB: SQLAlchemy 2.x(async) + asyncpg, Alembic 마이그레이션. 공간 타입은 GeoAlchemy2, 벡터 타입은 pgvector.
- Raw SQL을 쓸 때는 반드시 바인딩 파라미터를 쓴다.

### Redis + arq
- Redis가 맡는 일: arq 작업 큐, 챗봇 질문 수 제한 카운터, 짧은 캐시, 챗봇 대화 상태(TTL 1시간, 2026-11-25 변경).
- `maxmemory`를 걸고, 캐시 키에는 만료 시간을 둔다.
- 배치(수집·집계·색인)는 arq의 정기 작업(cron)으로 worker 컨테이너에서 실행한다. 실패하면 재시도하고 로그를 남긴다.
- 2차의 요청형 작업(AI 리포트 등)은 API가 큐에 작업을 넣고 작업 ID를 돌려준다. 화면은 그 ID로 상태를 조회한다.
- 세션은 Redis가 아니라 PostgreSQL에 둔다(ADR-0006). 서버를 재시작해도 유지되고, 탈퇴 시 계정과 함께 한 트랜잭션으로 지울 수 있다.

### AI
- LangGraph + LangChain으로 챗봇 흐름을 그래프로 만든다.
  - 흐름: `pii_scrub → 분류 → (필요 정보 확인 → 되묻기 | loan_calc) → 근거 검색 → 답변 생성 → 구조 검증`
- 답변은 Pydantic 모델로 검증한다. 실패하면 한 번 다시 생성하고, 그래도 실패하면 정해진 오류 응답을 돌려준다.
- 대화 상태는 Redis에 TTL 1시간으로만 둔다(2026-11-25 30분 → 1시간, 처리방침 같음). 소득·자산은 DB에 저장하지 않는다.

### 인증·보안
- 소셜 로그인은 Authlib(OAuth 2.0/OIDC, PKCE). 비밀번호 로그인이 없으므로 Argon2·JWT 라이브러리는 쓰지 않는다.
- 질문 수 제한은 Redis 카운터로 한다(사용자·IP별).

### 관측
- 오류 추적은 Sentry 무료 등급을 쓴다.
  - `send_default_pii=False`로 두고, `before_send`에서 요청 본문(챗봇 입력)을 지운다.
  - 처리방침의 국외 이전 항목에 Sentry를 추가한다.
- 로그는 JSON 한 줄 형식으로 남기고 CloudWatch Logs로 보낸다. 로그에 비밀값과 챗봇 입력 원문을 남기지 않는다.

### 코드 구조 (계층형 + domain)
```
backend/app/
  api/v1/  schemas/  services/  domain/  repositories/  models/  ai/  workers/  core/  db/
backend/migrations/   backend/tests/{unit,integration}/
```
- 의존 방향: `api → services → (domain, repositories, ai)`.
- `domain/`은 순수 함수만 둔다. 다른 계층, DB, LLM을 import하지 않는다.
- 이 규칙은 import-linter로 CI에서 검사한다.

### 테스트
- pytest + pytest-asyncio. API 테스트는 HTTPX ASGI 클라이언트로 한다.
- 통합 테스트는 Docker의 PostgreSQL(PostGIS·pgvector)과 Redis에 붙여 돌린다.
- LLM은 가짜 모델로 단위 테스트한다. 실제 Gemini 평가 세트는 별도 명령으로 돌린다.
- 부하 테스트(Locust)와 웹 취약점 점검(OWASP ZAP baseline)은 배포 전에 별도로 돌린다. 런타임 의존성에는 넣지 않는다.

## 검토한 대안
- Django + DRF — 관리자 화면과 인증이 기본으로 있지만, 이 프로젝트는 AI·데이터 중심 API라 FastAPI가 더 잘 맞는다.
- Redis 없이 PostgreSQL과 cron만 쓰기 — 가장 가볍다. 하지만 2차 요청형 작업 구조를 미리 잡아 두고, 큐 운영 경험을 보여 주려고 Redis를 택했다.
- Celery — 가장 흔하지만 무겁다(worker와 beat 프로세스). async 코드와 잘 맞는 arq가 소형 서버에 맞다.
- Prometheus + Grafana — 같은 서버에서 메모리를 수백 MB 더 쓴다. 필요해지면 나중에 붙인다.
- 헥사고날 구조, 기능별 폴더 — 이 규모에서는 계층형 + domain이 설명하기 쉽고 테스트 경계도 분명하다.

## 결과
- 좋은 점: 계산 로직을 DB 없이 테스트할 수 있다. 무거운 작업이 API와 분리된다. 오류와 로그를 추적할 수 있다.
- 비용·위험:
  - Redis만큼 메모리를 더 쓴다.
  - arq는 기능이 적고 개발이 활발하지 않은 편이다. 확인 결과(2026-11-18): 최신 릴리스는 0.28.0(2026-04-16)이고 Python 3.13을 지원한다. 그대로 쓰고, 1년 넘게 릴리스가 없으면 Dramatiq로 옮기는 것을 검토한다.
  - LangChain·LangGraph는 버전이 자주 바뀌므로 버전을 고정한다.

## 검증과 후속
- [x] import-linter로 `domain/` 의존 금지 규칙을 CI에서 검사한다(scripts/verify.sh)
- [ ] Sentry로 보내는 이벤트에 챗봇 입력이 없는지 테스트한다
- [x] 메모리 측정(2026-11-18, 빈 상태): api 47MB, worker 39MB, redis 19MB, db 25MB, 합계 ≈ 130MB. 데이터를 넣은 뒤 다시 측정한다
