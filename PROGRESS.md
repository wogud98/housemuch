# Progress

<!-- 짧게 유지한다. 지난 이력은 git log에 있다. 사실(검증된 것)과 계획을 섞지 않는다. -->

## 현재 상태
- 마지막 갱신: 2026-11-18, Claude Code
- 브랜치: `feat/t004-trades` (← `feat/scaffold` ← main 비어 있음)
- 목표: T-004 실거래 데이터 수집·정제·집계
- 상태: blocked (공공데이터포털 인증키 대기) — 키 없이 가능한 부분은 완료

## 검증된 사실
- 동작함:
  - DB 테이블 5개(regions, complexes, raw_trades, trades, price_stats) — 근거: `alembic upgrade head` → `downgrade base` → `upgrade head` 성공, `alembic check` 차이 없음
  - 시세 집계 규칙(중위가, 해제 제외, 3→6→12개월 확장, 변동계수, 시·도/구/동 묶기) — 근거: 단위 테스트
  - 재계산 서비스가 실제 DB에 price_stats를 저장하고, 두 번 돌려도 행이 늘지 않음 — 근거: 통합 테스트(housemuch_test DB)
  - `./scripts/verify.sh` 통과: backend 51개, frontend 3개
- 알려진 위험:
  - 응답 필드 이름·형식은 공개 자료 기준이며 실제 응답으로 확인 전(ADR-0002 구현 메모)
  - data.go.kr 아파트 상세 API가 403을 낸다는 2026-09 보고가 있음. 키를 받으면 먼저 확인
  - MIN_TRADES=5, HIGH_DISPERSION_CV=0.35는 임시값
  - frontend 개발 의존성 npm audit high 16건(런타임 0건)
  - 실행 중인 api·worker 컨테이너는 이전 이미지. 새 코드를 쓰려면 `docker compose ... up -d --build`
- 제약: 통합 테스트와 verify.sh는 DB 컨테이너가 떠 있어야 한다

## 이번 세션 변경
- `feat/scaffold`: `8accac1` 문서, `9ef6e52` 골격
- `feat/t004-trades`: DB 모델·마이그레이션, domain(housing, trade_parsing, price_stats), repository·service·worker 작업, 통합 테스트, CI에 DB 추가

## 검증 결과
| 명령 또는 수동 확인 | 결과 | 근거 / 실패 요약 |
|---|---|---|
| `./scripts/verify.sh` | pass | 2026-11-18, backend 51 tests, frontend 3 tests + build |
| alembic upgrade/downgrade/upgrade + check | pass | 2026-11-18, 개발 DB |
| CI(GitHub Actions) | 미실행 | 원격 저장소 없음 |

## 다음 한 단계
1. 인증키 받으면: 아파트 매매 API 1회 호출 → 응답을 `backend/tests/fixtures/`에 저장 → 필드 매핑·dedup_key 확정 → 수집 클라이언트와 upsert 구현 → 한 시·군·구 1개월치 수집

## 막힌 점 / 결정 필요
- 사용자: 공공데이터포털 인증키(아파트·오피스텔·연립다세대·단독다가구 매매 4개 API 활용신청)
- 사용자: GitHub 원격 저장소 생성 여부(CI 실행)
