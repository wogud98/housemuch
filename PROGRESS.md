# Progress

<!-- 짧게 유지한다. 지난 이력은 git log에 있다. 사실(검증된 것)과 계획을 섞지 않는다. -->

## 현재 상태
- 마지막 갱신: 2026-11-18, Claude Code
- 브랜치 / HEAD: `main` / (커밋 없음)
- 목표: T-003 프로젝트 골격 생성
- 상태: in-progress (T-003 시작 전, 새 의존성 승인 필요)

## 검증된 사실
- 동작함: 에이전트 규칙 설치 — 근거: bootstrap.sh 25개 파일 추가
- 알려진 위험: 코드가 없어 verify.sh가 실제 검사를 하지 않음 (exit 0 + "실행된 lint/typecheck/test가 없다" 경고)
- 제약: 백엔드 Python (사용자 지정)

## 이번 세션 변경
- uncommitted: 규칙 파일 설치, `AGENTS.md` 소개, `TODO.md`, `specs/001-product-requirements/spec.md` (Approved), `docs/adr/0001~0007` (accepted), `docs/architecture.md`

## 검증 결과
| 명령 또는 수동 확인 | 결과 | 근거 / 실패 요약 |
|---|---|---|
| `./scripts/verify.sh` | pass(검사 없음) | 2026-11-18, lint/test 미등록 |

## 다음 한 단계
1. T-003: frontend/backend/infra 골격 + verify.sh 명령 등록 + 서울 리전 비용 확인

## 막힌 점 / 결정 필요
- 사용자: T-003 의존성 목록 최종 승인 (백엔드는 ADR-0007 기준)
