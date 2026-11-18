#!/usr/bin/env bash
# 단일 검증 스크립트: 사람·에이전트 hook·CI가 모두 이것 하나를 실행한다. "완료"의 기계적 기준.
# 아래 자동 감지는 출발점일 뿐이다. 프로젝트의 실제 명령으로 PROJECT 블록을 채우는 것을 권장한다.
set -euo pipefail
cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)"

ran=0
step() { printf '\n▶ %s\n' "$1"; ran=1; }
have() { command -v "$1" >/dev/null 2>&1; }

# ── PROJECT: 프로젝트 고유 명령이 있으면 여기에 적고, 아래 자동 감지는 지워도 된다 ──
# step "lint";      <명령>
# step "typecheck"; <명령>
# step "test";      <명령>
# ─────────────────────────────────────────────────────────────────────────────

if [[ $ran -eq 0 ]]; then
  if [[ -f pyproject.toml || -f setup.py || -f requirements.txt ]]; then
    if have ruff; then step "lint (ruff)"; ruff check .; fi
    if have mypy; then step "typecheck (mypy)"; mypy .
    elif have pyright; then step "typecheck (pyright)"; pyright; fi
    if have pytest; then step "test (pytest)"; pytest -q; fi
  fi
  if [[ -f package.json ]]; then
    pm=npm; [[ -f pnpm-lock.yaml ]] && pm=pnpm; [[ -f yarn.lock ]] && pm=yarn; [[ -f bun.lockb || -f bun.lock ]] && pm=bun
    hasscript() { node -e "process.exit(require('./package.json').scripts?.['$1']?0:1)" 2>/dev/null; }
    hasscript lint      && { step "lint";      $pm run -s lint; }
    hasscript typecheck && { step "typecheck"; $pm run -s typecheck; }
    if ! hasscript typecheck && [[ -f tsconfig.json ]]; then step "typecheck (tsc)"; npx --no-install tsc --noEmit; fi
    hasscript test      && { step "test";      $pm test; }
  fi
  if [[ -f go.mod ]]; then step "vet"; go vet ./...; step "test"; go test ./...; fi
  if [[ -f Cargo.toml ]]; then step "clippy"; cargo clippy -q -- -D warnings; step "test"; cargo test -q; fi
fi

if [[ -x scripts/check-test-integrity.sh ]]; then
  printf '\n▶ test-integrity\n'; ./scripts/check-test-integrity.sh "${BASE_REF:-}"
fi

if [[ $ran -eq 0 ]]; then
  echo -e "\n⚠️  실행된 lint/typecheck/test가 없다. scripts/verify.sh 의 PROJECT 블록에 실제 명령을 채워라. (이 상태의 통과는 검증이 아니다)"
  exit 0
fi
echo -e "\n✅ verify passed"
