#!/usr/bin/env bash
# PreToolUse(Claude Code) / BeforeTool(Gemini CLI) hook: 위험한 셸 명령을 실행 전에 차단한다.
# 입력: stdin JSON의 .tool_input.command   차단: exit 2 + stderr(에이전트에게 사유 전달)
#
# 한계: 문자열 패턴 검사라 `sh -c`, 변수 치환, 스크립트 파일 경유 같은 우회는 다 막지 못한다.
#       실수 방지용 보조선이다. 샌드박스·권한 설정·브랜치 보호와 함께 써야 한다.
set -uo pipefail

input="$(cat)"
if command -v jq >/dev/null 2>&1; then
  cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)"
else
  cmd="$(printf '%s' "$input" | python3 -c 'import sys,json;print((json.load(sys.stdin).get("tool_input") or {}).get("command",""))' 2>/dev/null)"
fi
[[ -z "$cmd" ]] && exit 0

block() {
  echo "BLOCKED by guard-bash.sh: $1" >&2
  echo "이 명령이 정말 필요하면 실행하지 말고 사용자에게 이유를 설명하고 승인을 요청하라. (사용자는 직접 실행할 수 있다)" >&2
  exit 2
}
has() { printf '%s\n' "$cmd" | grep -Eq -- "$1"; }

S='(^|[;&|({[:space:]]|\$\()'   # 명령 시작 경계

# 1) 재귀 강제 삭제
has "${S}(sudo[[:space:]]+)?(/usr)?(/bin/)?rm[[:space:]]+([^;&|]*[[:space:]])?-[a-zA-Z]*([rR][a-zA-Z]*f|f[a-zA-Z]*[rR])" && block "rm -rf (재귀 강제 삭제)"
has "${S}(sudo[[:space:]]+)?(/bin/)?rm[[:space:]].*(--recursive.*--force|--force.*--recursive|-[rR][[:space:]]+-f|-f[[:space:]]+-[rR])" && block "rm -r -f (재귀 강제 삭제)"

# 2) 되돌리기 어려운 git 조작
has "${S}git[[:space:]].*push([[:space:]].*)?[[:space:]](--force|--force-with-lease|-f)([[:space:]=]|$)" && block "git push --force"
has "${S}git[[:space:]].*push([[:space:]].*)?[[:space:]]\+[^[:space:]]" && block "git push +refspec (강제 push)"
has "${S}git[[:space:]].*reset[[:space:]]+(.*[[:space:]])?--hard" && block "git reset --hard"
has "${S}git[[:space:]].*clean[[:space:]]+(.*[[:space:]])?-[a-zA-Z]*f" && block "git clean -f"
has "${S}git[[:space:]].*(checkout|restore)[[:space:]]+(.*[[:space:]])?(--[[:space:]]+)?\.([[:space:]]|$)" && block "작업 트리 전체 되돌리기 (git checkout/restore .)"
has "${S}git[[:space:]].*branch[[:space:]]+(.*[[:space:]])?-D([[:space:]]|$)" && block "git branch -D (병합 안 된 브랜치 강제 삭제)"
has "--no-verify([[:space:]]|$)" && block "--no-verify (hook 우회)"

# 3) 권한 상승·시스템 파괴·원격 스크립트 실행
has "${S}sudo([[:space:]]|$)" && block "sudo"
has "(curl|wget)[^|]*\|[[:space:]]*(sudo[[:space:]]+)?(ba|z)?sh([[:space:]]|$)" && block "원격 스크립트를 셸로 바로 실행 (curl | sh)"
has "${S}(mkfs(\.[a-z0-9]+)?|diskutil[[:space:]]+(erase|zero)|dd[[:space:]]+.*of=/dev/)" && block "디스크 포맷/덮어쓰기"
has "${S}chmod[[:space:]]+(-R[[:space:]]+)?(0?777|a\+rwx)" && block "chmod 777"

# 4) 비밀값 파일 접근 (.env.example / .env.sample / .env.template 은 허용)
envhit="$(printf '%s\n' "$cmd" | grep -Eo '(^|[^A-Za-z0-9_.-])\.env(\.[A-Za-z0-9_-]+)?' | sed -E 's/^[^.]//' | grep -Ev '^\.env\.(example|sample|template|dist)$' || true)"
[[ -n "$envhit" ]] && block "비밀값 파일 접근 ($envhit)"
has "(^|[^A-Za-z0-9_-])(secrets/|id_rsa|id_ed25519|\.pem([[:space:]\"']|$)|\.aws/credentials)" && block "비밀값·키 파일 접근"

# 5) 테스트 파일 삭제
has "${S}(git[[:space:]]+)?rm[[:space:]]+(.*[[:space:]/])?((tests?|__tests__|spec|e2e)(/|[[:space:]]|$)|test_[^[:space:]/]*\.py|[^[:space:]]*(_test\.(py|go)|\.(test|spec)\.[cm]?[jt]sx?|Test\.java))" && block "테스트 파일 삭제 — 테스트를 지워서 통과시키지 말 것"

exit 0
