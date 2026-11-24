#!/usr/bin/env bash
# 처음 한 번: 내 컴퓨터(로컬 compose)의 DB를 운영 서버로 옮긴다(실거래·경계·테두리·지식 색인 등 그대로).
# 운영 DB의 기존 내용은 지워진다. 첫 배포(deploy 작업) 뒤, 아직 사용자가 없을 때만 쓴다.
# 회원·로그인 표(users·auth_identities·sessions)는 구조만 옮기고 내용은 옮기지 않는다(내 컴퓨터의 시험 계정).
# 사용: SERVER_HOST=3.35.1.2 scripts/deploy/db-push.sh   (SSH 키: SSH_KEY, 기본 ~/.ssh/housemuch)
set -euo pipefail
: "${SERVER_HOST:?terraform output server_ip}"
key="${SSH_KEY:-$HOME/.ssh/housemuch}"
dump="$(mktemp -t housemuch).dump"
trap 'rm -f "$dump"' EXIT
docker compose -f "$(dirname "$0")/../../infra/docker-compose.yml" exec -T db \
  pg_dump -U housemuch -Fc --no-owner \
  --exclude-table-data=users --exclude-table-data=auth_identities --exclude-table-data=sessions \
  housemuch > "$dump" < /dev/null  # exec가 표준 입력을 먹어 아래 확인 질문의 답이 사라지지 않게
echo "덤프: $(du -h "$dump" | cut -f1)"
read -r -p "운영 DB(${SERVER_HOST})를 이 덤프로 덮어씁니다. 계속할까요? [y/N] " ok
[ "$ok" = "y" ] || exit 1
scp -q -i "$key" "$dump" "ubuntu@${SERVER_HOST}:/tmp/housemuch.dump"
ssh -i "$key" "ubuntu@${SERVER_HOST}" 'cd /opt/housemuch \
  && docker compose -f docker-compose.prod.yml stop api worker \
  && docker compose -f docker-compose.prod.yml exec -T db pg_restore -U housemuch -d housemuch --clean --if-exists --no-owner < /tmp/housemuch.dump; \
  rm -f /tmp/housemuch.dump; docker compose -f docker-compose.prod.yml up -d'
echo "옮김 완료. 확인: curl \$PUBLIC_URL/api/health"
