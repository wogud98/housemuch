#!/usr/bin/env bash
# 처음 한 번: 내 컴퓨터(로컬 compose)의 DB를 운영 서버로 옮긴다(실거래·경계·테두리·지식 색인 등 그대로).
# 운영 DB의 기존 내용은 지워진다. 첫 배포(deploy 작업) 뒤, 아직 사용자가 없을 때만 쓴다.
# 사용: SERVER_HOST=3.35.1.2 scripts/deploy/db-push.sh
set -euo pipefail
: "${SERVER_HOST:?terraform output server_ip}"
dump="$(mktemp -t housemuch).dump"
trap 'rm -f "$dump"' EXIT
docker compose -f "$(dirname "$0")/../../infra/docker-compose.yml" exec -T db \
  pg_dump -U housemuch -Fc --no-owner housemuch > "$dump"
echo "덤프: $(du -h "$dump" | cut -f1)"
read -r -p "운영 DB(${SERVER_HOST})를 이 덤프로 덮어씁니다. 계속할까요? [y/N] " ok
[ "$ok" = "y" ] || exit 1
scp -q "$dump" "ubuntu@${SERVER_HOST}:/tmp/housemuch.dump"
ssh "ubuntu@${SERVER_HOST}" 'cd /opt/housemuch \
  && docker compose -f docker-compose.prod.yml stop api worker \
  && docker compose -f docker-compose.prod.yml exec -T db pg_restore -U housemuch -d housemuch --clean --if-exists --no-owner < /tmp/housemuch.dump; \
  rm -f /tmp/housemuch.dump; docker compose -f docker-compose.prod.yml up -d'
echo "옮김 완료. 확인: curl \$PUBLIC_URL/api/health"
