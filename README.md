# HOWs MUCH · 하우스머치

**우리 동네 집값과 대출, 지도 한 장에서.**
전국 동네별 실거래 시세를 지도 색으로 보여 주고, 내 예산으로 살 수 있는 곳과 대출 한도를 AI 상담으로 알려 주는 서비스입니다.

- 서비스: https://d3a1mroarqb5cq.cloudfront.net
- 설계 문서: [`docs/architecture.md`](docs/architecture.md) · 설계 결정 기록(ADR): [`docs/adr/`](docs/adr/)

## 주요 기능

| 기능 | 내용 |
|---|---|
| 시세 지도 | 시·도 → 시·군·구 → 읍·면·동(5,067곳)까지 실거래 중위가를 색으로. 기본은 거래가, 범례에서 평당가로 전환. 확대하면 3D 건물·단지별 시세·미니맵 |
| 살 수 있는 곳 | 모은 돈·연소득으로 은행 대출과 정책대출(디딤돌·보금자리론) 한도를 계산해, 살 수 있는 거래 비율을 지도에 칠함 |
| 재리 AI 상담 | 대출 한도 계산과 전월세·대출 규정 안내. 금액은 계산 코드가, 규정은 공식 원문 문서가 근거 |

## 구조

```
브라우저 (Next.js 정적 페이지 + MapLibre)
   │  https://<CloudFront 주소>  (화면과 API가 같은 주소)
   ▼
CloudFront ─┬─ /*     → S3 (정적 파일·경계 타일 PMTiles)
            └─ /api/* → 서버 1대 (Docker Compose, 비밀 헤더가 있어야 통과)
                         ├─ proxy  : Caddy (HTTPS)
                         ├─ api    : FastAPI ── LangGraph/LangChain ── Gemini API
                         ├─ worker : arq (수집·집계·색인 정기 작업) ── 공공데이터포털 API
                         ├─ redis  : 작업 큐 · 질문 수 제한 · 캐시 · 대화 상태(1시간)
                         └─ db     : PostgreSQL + PostGIS + pgvector (매일 백업 → S3)
비밀값: SSM Parameter Store · 인프라: Terraform · CI/CD: GitHub Actions(OIDC) · 오류: Sentry
```

## 기술 선택과 이유

| 영역 | 선택 | 이유 |
|---|---|---|
| 지도 | MapLibre GL + PMTiles | 수천 개 동을 색칠해도 빠르고 모양을 자유롭게. 경계는 정적 파일(213MB → 17MB), 시세만 API로 받아 색을 입힘 |
| 화면 배포 | Next.js 정적 내보내기 + S3·CloudFront | 화면에 서버가 필요 없어 비용이 거의 0 |
| 서버 | FastAPI(async), 서버 1대 Docker Compose | 외부 API·AI 호출을 기다리는 동안 다른 요청 처리. 월 비용을 서버 1대로 고정 |
| DB | PostgreSQL + PostGIS + pgvector | 위치 검색(단지 마커)과 AI 문서 검색을 DB 하나로 |
| AI | LangGraph + Gemini, RAG + 계산 도구 | 분기·되묻기·검사를 그래프로. 숫자는 테스트된 계산 코드만 만들고, 언어 모델은 문장만 |

## AI 상담이 숫자를 지어내지 못하게
- 대출 금액은 계산 코드(`backend/app/domain/loan_calc.py`)가 만들고, 같은 입력으로 한 번 더 계산해 결과가 같은지 확인합니다.
- 답변 모델은 금액 대신 `{{집값1}}` 같은 자리 표시만 쓰고, 코드가 채웁니다. 답변 속 금액이 확인된 값이 아니면 다시 쓰게 합니다.
- 대출 규칙 값 291개마다 공식 원문 문장을 붙이고([`knowledge/loan/rules.evidence.json`](knowledge/loan/rules.evidence.json)), 테스트와 원문 대조 스크립트로 검사합니다.
- AI에 보내기 전 개인 식별 정보(주민번호·전화·이메일·계좌·상세주소)를 지웁니다.

## 보안
- 로그인: Google·카카오 OAuth(Authorization Code + PKCE)를 서버가 처리, 브라우저에는 HttpOnly·Secure 세션 쿠키만. 상태를 바꾸는 요청은 CSRF 헤더 검사
- 비밀값은 SSM Parameter Store, 배포는 GitHub Actions OIDC(오래 가는 키 없음)
- 소득·자산은 사용자가 동의할 때만 암호화해 저장하고 30일 미접속 시 삭제
- 질문 수 제한(계정·기기·IP마다 3시간 구간별, 서비스 전체 하루 상한)

## 데이터
- 실거래가: 국토교통부 실거래가 공개시스템(공공데이터포털 API). 매일 최근 3개월을 다시 받아 반영
- 행정구역 경계: 브이월드 · 배경 지도: OpenFreeMap · 지하철 노선: OpenStreetMap

## 로컬에서 실행

```sh
docker compose -f infra/docker-compose.yml up -d --build   # DB·Redis·API·worker → http://127.0.0.1:8000/health
(cd backend && uv sync && uv run pytest -q)                 # 백엔드 테스트
(cd frontend && npm ci && npm run dev)                      # http://localhost:3000
./scripts/verify.sh                                          # 전체 검증
```

비밀값(`.env`)은 저장소에 없습니다. 필요한 설정 이름은 `backend/app/core/config.py`에 있습니다.

## 저장소 구조
- `frontend/` Next.js + MapLibre 화면
- `backend/` FastAPI · LangGraph 상담 · 수집·집계 작업
- `knowledge/` 상담 근거 문서(법령·대출 규정 원문 발췌)와 대출 규칙
- `infra/` Docker Compose · Caddy · Terraform
- `docs/` 구조·운영 문서와 설계 결정 기록
