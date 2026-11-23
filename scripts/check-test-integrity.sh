#!/usr/bin/env bash
# 기준 브랜치 대비 테스트 변조를 탐지한다: 테스트 파일 삭제, skip/only 추가, assert 수 감소, 테스트·CI 설정 변경.
# 의도된 변경이면 커밋 메시지에 [test-change-approved] 를 넣고 사람 리뷰를 받는다.
# 한계: 정규식 휴리스틱이라 오탐·미탐이 있다(정당한 리팩터링으로 assert가 줄 수 있고, 구현 쪽 하드코딩은 못 잡는다).
set -euo pipefail
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || { echo "git 저장소 아님, 건너뜀"; exit 0; }

BASE="${1:-}"
if [[ -z "$BASE" ]]; then
  for c in origin/main origin/master main master; do
    git rev-parse --verify -q "$c" >/dev/null && { BASE="$c"; break; }
  done
fi
[[ -z "$BASE" ]] && { echo "기준 브랜치 없음, 건너뜀"; exit 0; }
[[ "$(git rev-parse HEAD 2>/dev/null)" == "$(git rev-parse "$BASE")" ]] && git diff --quiet HEAD && { echo "기준과 동일, 건너뜀"; exit 0; }

# 로그를 먼저 변수에 담는다: pipefail 아래에서 `git log | grep -q`는 grep이 먼저 끝나 git log가 SIGPIPE로 실패하고,
# 승인 표시가 있어도 "없음"으로 처리되던 버그가 있었다(2026-11-23 확인)
approved_log="$(git log "$BASE"..HEAD --format=%B 2>/dev/null || true)"
if grep -q '\[test-change-approved\]' <<<"$approved_log"; then
  echo "⚠️  [test-change-approved] 커밋 있음 — 사람 리뷰 필요"; exit 0
fi

TEST_RE='(^|/)(tests?|__tests__|spec|e2e)/|_test\.(py|go)$|(^|/)test_[^/]*\.py$|\.(test|spec)\.[cm]?[jt]sx?$|Test\.(java|kt)$'
CFG_RE='(^|/)(conftest\.py|pytest\.ini|setup\.cfg|tox\.ini|jest\.config\.[^/]*|vitest\.config\.[^/]*|playwright\.config\.[^/]*)$|(^|/)\.github/workflows/'
fail=0

# 커밋된 변경 + 작업 트리 변경 모두 본다
diff_names() { git diff --name-only "$@" "$BASE" -- . 2>/dev/null; }

deleted="$(git diff --name-only --diff-filter=D "$BASE" 2>/dev/null | grep -E "$TEST_RE" || true)"
[[ -n "$deleted" ]] && { echo "❌ 삭제된 테스트 파일:"; echo "$deleted"; fail=1; }

added="$(git diff -U0 "$BASE" -- . 2>/dev/null | grep -E '^\+' | grep -vE '^\+\+\+' || true)"
skips="$(printf '%s\n' "$added" | grep -nE '@pytest\.mark\.(skip|xfail)|pytest\.skip\(|\b(it|test|describe)\.(skip|only|todo)\(|\bx(it|describe|test)\(|@Disabled|@Ignore|t\.Skip\(|--passWithNoTests' || true)"
[[ -n "$skips" ]] && { echo "❌ 추가된 skip/only:"; echo "$skips"; fail=1; }

suppress="$(printf '%s\n' "$added" | grep -nE '# type: ignore|@ts-ignore|@ts-nocheck|eslint-disable|# noqa|as any\b|except[^:]*:[[:space:]]*pass' || true)"
[[ -n "$suppress" ]] && { echo "⚠️  추가된 검사 무력화 구문 (리뷰 필요):"; echo "$suppress"; }

ASSERT_RE='\bassert|expect\(|assert[A-Z]|\brequire\.|\.should\b|t\.(Error|Fatal)'
count_base() { local files; files="$(git ls-tree -r --name-only "$BASE" | grep -E "$TEST_RE" || true)"; [[ -z "$files" ]] && { echo 0; return; }
  local n=0 f; while IFS= read -r f; do n=$(( n + $(git show "$BASE:$f" 2>/dev/null | grep -cE "$ASSERT_RE" || true) )); done <<<"$files"; echo $n; }
count_work() { local files; files="$(git ls-files | grep -E "$TEST_RE" || true)"; [[ -z "$files" ]] && { echo 0; return; }
  local n=0 f; while IFS= read -r f; do [[ -f "$f" ]] && n=$(( n + $(grep -cE "$ASSERT_RE" "$f" || true) )); done <<<"$files"; echo $n; }
before="$(count_base)"; after="$(count_work)"
if (( after < before )); then echo "❌ assertion 수 감소: $before → $after"; fail=1; fi

cfg="$(diff_names | grep -E "$CFG_RE" || true)"
[[ -n "$cfg" ]] && { echo "❌ 테스트/CI 설정 변경 (사람 리뷰 필요):"; echo "$cfg"; fail=1; }

(( fail == 0 )) && echo "✅ test integrity OK (base: $BASE, asserts: $before → $after)"
exit $fail
