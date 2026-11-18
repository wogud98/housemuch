#!/usr/bin/env bash
# 병렬 에이전트 작업용 git worktree 만들기 (작업마다 별도 폴더 + 별도 브랜치)
# 사용: scripts/new-agent-worktree.sh <작업이름> [기준브랜치=main]
# 주의: worktree는 작업 분리 도구이지 보안 격리가 아니다(같은 사용자 권한으로 모든 파일에 접근 가능).
set -euo pipefail

name="${1:?작업 이름이 필요하다 (예: api-tests)}"
base="${2:-main}"
root="$(git rev-parse --show-toplevel)"
safe="$(printf '%s' "$name" | tr -cs 'A-Za-z0-9._-' '-' | sed 's/-*$//')"
branch="agent/${safe}"
path="$(dirname "$root")/$(basename "$root")-${safe}"

if git -C "$root" remote get-url origin >/dev/null 2>&1; then
  git -C "$root" fetch origin "$base" && start="origin/$base"
else
  start="$base"
fi
git -C "$root" worktree add -b "$branch" "$path" "$start"

cat <<EOF
Worktree: $path
Branch:   $branch

다음:   cd "$path"   # 에이전트는 이 폴더 안에서만 편집·검증·작은 커밋
끝나면: git push -u origin $branch → PR → 병합 후
        git -C "$root" worktree remove "$path" && git -C "$root" branch -d $branch
규칙:   lockfile·마이그레이션·생성 파일은 담당 worktree 하나만 수정. 병합은 한 명이 순서대로.
EOF
