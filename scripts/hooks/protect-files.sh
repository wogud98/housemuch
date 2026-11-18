#!/usr/bin/env bash
# PreToolUse(Claude Code: Edit|Write|MultiEdit) / BeforeTool(Gemini CLI: write_file|replace) hook
#  - 비밀값 파일(.env*, secrets/, *.pem, *.key) 편집 차단
#  - "이미 존재하는" 테스트 파일·테스트 설정·CI 파일 수정 차단 (새 테스트 파일 만들기는 허용)
#    사람이 테스트 수정을 허락할 때: 프로젝트 루트에서  touch .agent/allow-test-edits   (끝나면 삭제)
# 차단: exit 2 + stderr
set -uo pipefail

input="$(cat)"
if command -v jq >/dev/null 2>&1; then
  file="$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // .tool_input.notebook_path // empty' 2>/dev/null)"
else
  file="$(printf '%s' "$input" | python3 -c 'import sys,json;t=json.load(sys.stdin).get("tool_input") or {};print(t.get("file_path") or t.get("path") or t.get("notebook_path") or "")' 2>/dev/null)"
fi
[[ -z "$file" ]] && exit 0

root="${CLAUDE_PROJECT_DIR:-${GEMINI_PROJECT_DIR:-$PWD}}"
rel="${file#"$root"/}"
base="$(basename "$file")"

# 1) 비밀값 파일
if [[ "$base" =~ ^\.env(\..+)?$ && ! "$base" =~ ^\.env\.(example|sample|template|dist)$ ]] \
|| [[ "$rel" =~ (^|/)secrets/ ]] || [[ "$base" =~ \.(pem|key|p12|pfx)$ ]]; then
  echo "BLOCKED by protect-files.sh: '$rel' 은 비밀값 파일이다. 직접 편집하지 말고, 필요한 키 이름과 형식을 사용자에게 알려라 (.env.example 에는 써도 된다)." >&2
  exit 2
fi

# 2) 기존 테스트·검증 파일
[[ -f "$root/.agent/allow-test-edits" ]] && exit 0
[[ -e "$file" ]] || exit 0    # 새 파일 생성은 허용

if [[ "$rel" =~ (^|/)(tests?|__tests__|spec|e2e)/ ]] \
|| [[ "$base" =~ (_test\.(go|py)|^test_.*\.py|\.(test|spec)\.[cm]?[jt]sx?|Test\.(java|kt)|_spec\.rb)$ ]] \
|| [[ "$base" =~ ^(conftest\.py|pytest\.ini|tox\.ini|setup\.cfg|jest\.config\..*|vitest\.config\..*|playwright\.config\..*|\.coveragerc)$ ]] \
|| [[ "$rel" =~ (^|/)\.github/workflows/ ]] \
|| [[ "$rel" =~ (^|/)scripts/(verify\.sh|check-test-integrity\.sh|hooks/) ]]; then
  echo "BLOCKED by protect-files.sh: '$rel' 은 보호된 테스트/검증 파일이다." >&2
  echo "테스트를 바꿔서 통과시키지 말고 구현을 고쳐라. 테스트가 틀렸다고 판단되면 근거와 함께 사용자에게 보고하고 멈춰라." >&2
  echo "(사용자가 허락하면: touch .agent/allow-test-edits)" >&2
  exit 2
fi
exit 0
