#!/usr/bin/env bash
# Stop hook (Claude Code): 코드가 바뀐 상태로 끝내려 하면 scripts/verify.sh 를 돌리고,
# 실패하면 exit 2 로 에이전트를 돌려보내 고치게 한다. 한 번 돌려보낸 뒤에는(stop_hook_active) 무한루프 방지를 위해 통과시킨다.
set -uo pipefail
input="$(cat)"
active="$(printf '%s' "$input" | jq -r '.stop_hook_active // false' 2>/dev/null || echo false)"
if [[ "$active" == "true" ]]; then
  echo "verify 재시도 후에도 실패했을 수 있다. 실패 내용을 사용자에게 그대로 보고하라." >&2
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$PWD}" || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0
[[ -x scripts/verify.sh ]] || exit 0

# 문서(.md) 말고 바뀐 것이 없으면 생략
changed="$( { git diff --name-only HEAD 2>/dev/null; git ls-files -o --exclude-standard; } | grep -Ev '\.md$' | grep -v '^\.agent/' || true)"
[[ -z "$changed" ]] && exit 0

if ! out="$(./scripts/verify.sh 2>&1)"; then
  echo "scripts/verify.sh 실패. 테스트를 수정·삭제·skip하지 말고 구현을 고쳐라:" >&2
  printf '%s\n' "$out" | tail -n 60 >&2
  exit 2
fi
exit 0
