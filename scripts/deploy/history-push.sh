#!/usr/bin/env bash
# 과거 실거래 옮기기: 내 컴퓨터에서 받아 둔 원본 응답(raw_trades)·단지 좌표를 운영에 넣는다(services/history_transfer).
# 운영 DB를 덮어쓰지 않는다: 운영에 이미 받은 달은 건너뛰고, 단지 번호는 이름·지번으로 다시 맞춘다(즐겨찾기 안전).
# 다시 돌려도 안전하다(넣은 달은 건너뜀). 넣은 뒤 그 첫 달부터 이번 달까지 시세를 다시 계산한다.
# 사용: SERVER_HOST=3.35.1.2 FROM=202006 TO=202505 scripts/deploy/history-push.sh   (SSH 키: SSH_KEY, 기본 ~/.ssh/housemuch)
set -euo pipefail
: "${SERVER_HOST:?terraform output server_ip}"
: "${FROM:?계약 연월 YYYYMM부터}"
: "${TO:?계약 연월 YYYYMM까지}"
key="${SSH_KEY:-$HOME/.ssh/housemuch}"
root="$(cd "$(dirname "$0")/../.." && pwd)"
file="$root/build/history/history_${FROM}_${TO}.jsonl.gz"
if [ ! -s "$file" ]; then
  mkdir -p "$(dirname "$file")"
  (cd "$root/backend" && uv run python -m app.workers.cli export-history --from "$FROM" --to "$TO" --out "$file")
fi
echo "파일: $file ($(du -h "$file" | cut -f1))"
read -r -p "운영(${SERVER_HOST})에 넣을까요? 운영에 없는 달만 넣습니다. [y/N] " ok
[ "$ok" = "y" ] || exit 1
name="$(basename "$file")"
ssh -i "$key" "ubuntu@${SERVER_HOST}" 'mkdir -p /opt/housemuch/import'
scp -q -i "$key" "$file" "ubuntu@${SERVER_HOST}:/opt/housemuch/import/${name}"
# 오래 걸리므로 서버에서 백그라운드로(접속을 끊어도 계속). 기록은 import/import.log
ssh -i "$key" "ubuntu@${SERVER_HOST}" "cd /opt/housemuch && nohup docker compose -f docker-compose.prod.yml run --rm -T \
  -v /opt/housemuch/import:/import api python -m app.workers.cli import-history /import/${name} \
  > import/import.log 2>&1 < /dev/null &"
echo "운영에서 넣는 중입니다. 진행 보기: ssh -i $key ubuntu@${SERVER_HOST} tail -f /opt/housemuch/import/import.log"
echo "끝나면(마지막 줄 price_stats …) 파일 지우기: ssh -i $key ubuntu@${SERVER_HOST} rm /opt/housemuch/import/${name}"
