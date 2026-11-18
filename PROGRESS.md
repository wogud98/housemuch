# Progress

<!-- 짧게 유지한다. 지난 이력은 git log에 있다. 사실(검증된 것)과 계획을 섞지 않는다. -->

## 현재 상태
- 마지막 갱신: 2026-11-18, Claude Code
- 브랜치: `feat/scaffold` (main 브랜치에는 아직 커밋이 없음)
- 목표: T-003 프로젝트 골격 — 완료, 사용자 코드 검토 대기
- 상태: ready-for-review

## 검증된 사실
- 동작함:
  - backend: ruff·mypy(strict)·import-linter(계층 규칙 2개)·pytest 8개 통과 — 근거: `./scripts/verify.sh`
  - import-linter가 `domain/`의 금지 import를 실제로 잡음 — 근거: 임시 파일로 BROKEN 확인 후 삭제
  - frontend: ESLint·tsc·Vitest 3개·정적 빌드(`out/`) 통과
  - 로컬 compose: db(postgis 3.7.0, vector 0.8.7), redis(maxmemory 64mb, volatile-lru), api(`/health` → `{"status":"ok"}`, appuser로 실행), worker(arq, heartbeat cron 등록) 기동
  - 메모리(빈 상태): api 47MB, worker 39MB, redis 19MB, db 25MB
- 알려진 위험:
  - frontend 개발 의존성(eslint-config-next → fast-glob)에 npm audit high 16건. 런타임 의존성은 0건(`npm audit --omit=dev`). 강제 수정(`--force`)은 하지 않음
  - Terraform이 설치되어 있지 않아 `infra/terraform`은 문법 검사를 하지 않음
  - 배경 지도는 MapLibre 데모 타일(임시). 화면을 브라우저로 직접 확인하지는 않았고, 빌드된 HTML만 확인함
  - `postgis/postgis` 이미지는 arm64 빌드가 없어 `pgvector/pgvector:pg17` + `postgresql-17-postgis-3`로 바꿈
- 제약: 공개 배포 전 `LLM_TIER=paid` 필수(코드로 강제)

## 이번 세션 변경
- `8accac1`: 규칙·spec·ADR 0001~0006
- (이번 커밋): backend/frontend/infra/knowledge 골격, ADR-0007, verify.sh·CI 실제 명령

## 검증 결과
| 명령 또는 수동 확인 | 결과 | 근거 / 실패 요약 |
|---|---|---|
| `./scripts/verify.sh` | pass | 2026-11-18, backend 5단계 + frontend 4단계 실행 |
| `docker compose -f infra/docker-compose.yml up -d --build` + `curl /health` | pass | 2026-11-18 |
| CI(GitHub Actions) | 미실행 | 원격 저장소 없음 |

## 다음 한 단계
1. 사용자 코드 검토 → 피드백 반영 → main 병합
2. T-004: 공공데이터포털 인증키 발급 → 응답 필드·호출 한도 확인 → DB 모델·Alembic·수집 구현

## 막힌 점 / 결정 필요
- 사용자: 공공데이터포털 활용신청(T-004에 필요)
- 사용자: GitHub 원격 저장소 생성 여부(CI 실행에 필요)
