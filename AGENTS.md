# 하우스머치 (housemuch) — Agent guide

<!-- 모든 AI 에이전트(Claude Code, Codex, Gemini CLI)가 읽는 단일 원본. CLAUDE.md / GEMINI.md는 이 파일을 불러오기만 한다. 200줄 미만 유지. -->

## 한 줄 소개
전국 동네별 부동산 시세를 지도 색상으로 보여주고, 시세 추이·동네 이슈·기사·AI 리서치와 부동산 상담 챗봇(RAG)을 제공하는 미니멀 웹사이트. 대상: "우리 집·우리 동네 얼마지?"가 궁금한 일반 사용자. 목적: 백엔드·AI 활용·설계 역량을 보여주는 개인 포트폴리오.

## 세션 시작 (매번)
1. `git status --short`, `git log --oneline -10` 확인
2. `PROGRESS.md` → `TODO.md` → 관련 `docs/adr/` 읽기
3. `./scripts/verify.sh` 실행해 기준 상태 확인 (실패하면 새 작업 시작 전에 보고)
4. TODO 하나 선택 → 완료기준·검증 명령을 먼저 말하기

## 저장소 지도
- `backend/app/`: FastAPI. 계층 `api → services → ai → schemas → repositories → models → db → core`, 순수 로직은 `domain/` (ADR-0007, import-linter로 강제)
- `backend/tests/`: `unit/`(domain·core), `integration/`(API·DB). 규칙: `app/core/config.py → tests/unit/test_config.py`
- `frontend/src/`: Next.js 정적 내보내기 + MapLibre. 테스트는 같은 폴더의 `*.test.ts`
  - `frontend/AGENTS.md`는 `next dev`가 자동으로 만드는 파일이다. frontend 작업 전에 읽는다(Next.js 16 문서: `frontend/node_modules/next/dist/docs/`)
- `knowledge/`: 챗봇 지식 OKF v0.2 번들 (`knowledge/README.md`)
- `infra/`: `docker-compose.yml`(로컬), `Caddyfile`(운영 HTTPS), `db/`(PostGIS+pgvector 이미지), `terraform/`
- 문서: `docs/` · 설계 결정: `docs/adr/` · 스펙: `specs/` · 나중 과제 보관함: `docs/backlog.md`
- 생성 파일(직접 수정 금지): `backend/uv.lock` → `uv lock`, `backend/migrations/versions/` → 적용된 마이그레이션은 고치지 말고 새 마이그레이션을 추가, `frontend/package-lock.json` → `npm install`, `frontend/out/` → `npm run build`

## 명령 (저장소 루트에서)
```sh
docker compose -f infra/docker-compose.yml up -d --build   # 로컬 DB·Redis·API·worker → http://127.0.0.1:8000/health
(cd backend && uv sync)                                     # backend 설치
(cd backend && uv run ruff check . && uv run mypy app tests && uv run lint-imports)
(cd backend && uv run pytest -q)                            # DB 필요(위 compose). 단일 테스트: uv run pytest tests/unit/test_config.py::test_name
(cd backend && uv run alembic upgrade head)                 # 마이그레이션 적용. 새 파일: uv run alembic revision --autogenerate -m "설명" → 반드시 읽고 고친 뒤 커밋
(cd frontend && npm ci)                                     # frontend 설치
(cd frontend && npm run lint && npm run typecheck && npm test)   # 단일 테스트: npx vitest run src/lib/config.test.ts
(cd frontend && npm run dev)                                # http://localhost:3000
(cd frontend && npm run build)                              # 정적 파일 → frontend/out/
./scripts/verify.sh         # 전체 검증 = 완료 판정 기준
```

## 지켜야 할 규칙
- 완료기준을 만족하는 가장 작은 변경을 한다.
- 동작이 바뀌면 테스트를 추가하거나 고친다. 기존 테스트를 삭제·skip·완화해서 통과시키지 않는다.
- 다음은 과제에 명시돼 있지 않으면 먼저 묻는다: 공개 API, DB 스키마, lockfile, 생성 파일, 새 의존성.
- `.env*`와 비밀값은 읽지도 커밋하지도 않는다.
- 기본 브랜치에 직접 커밋·push하지 않는다. 작업 브랜치를 쓴다.
- 금액은 원 단위 정수(bigint), 면적은 ㎡로 저장한다.
- 시세·대출 수치는 DB 값이나 `loan_calc` 결과만 쓴다. LLM이 숫자를 만들지 않는다.
- 사용자의 소득·자산 입력은 사용자가 저장에 동의한 경우에만 암호화해 저장한다(상담 전 설문, 30일 미접속 시 삭제, specs/003 6-1). 그 밖에는 저장하지 않고, LLM 호출 전에 `pii_scrub`을 거친다.
- 실거래 데이터는 공공데이터포털 API로만 받는다(스크래핑 금지).

## 커밋 메시지·PR 제목
- 형식 `type: 제목`. 제목은 짧은 한국어 명사형, 끝에 마침표 없음, "~했습니다/~입니다" 금지. 괄호 범위(`feat(backend):`) 쓰지 않음. 범위는 대시(F1–F11).
- type: feat · fix · docs · style(포맷만) · design(화면·CSS) · test · refactor · build(빌드·의존성) · ci · perf · chore · rename · remove
- 본문은 필요할 때만: 무엇을·왜. 관련 이슈는 끝에(`Fixes #1`).

## 문서 계약
- 동작·API·설정·개발 절차가 바뀌면 같은 변경 안에서 문서를 고친다.
- 되돌리기 어렵거나 여러 모듈에 영향을 주는 결정은 `docs/adr/NNNN-*.md`로 남긴다.
- 멈출 때마다 `PROGRESS.md`를 증거와 함께 갱신한다: 커밋, 바꾼 경로, 명령과 결과, 다음 한 단계, 막힌 점.
- 완료 판정: `docs/agent/definition-of-done.md`

## 영역별 안내 (필요할 때만 읽기)
- 전체 구조·API·데이터 모델: `docs/architecture.md`
- 요구사항: `specs/001-product-requirements/spec.md`
