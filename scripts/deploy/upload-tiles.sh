#!/usr/bin/env bash
# 지도 타일(frontend/public/tiles/*.pmtiles, 생성물이라 git에 없음)을 운영 S3에 올린다.
# 타일을 다시 만들었을 때만 실행한다(scripts/build-tiles.sh). 배포 작업은 tiles/를 건드리지 않는다.
# 사용: WEB_BUCKET=housemuch-web-123456789012 DISTRIBUTION_ID=E123ABC scripts/deploy/upload-tiles.sh
set -euo pipefail
: "${WEB_BUCKET:?terraform output web_bucket}"
: "${DISTRIBUTION_ID:?terraform output distribution_id}"
cd "$(dirname "$0")/../.."
ls frontend/public/tiles/*.pmtiles >/dev/null
# 타일은 하루 캐시(다시 만들면 아래 캐시 비우기로 바로 반영). PMTiles는 범위 요청(Range)으로 읽는다
aws s3 sync frontend/public/tiles "s3://${WEB_BUCKET}/tiles" --delete \
  --content-type application/octet-stream --cache-control "public, max-age=86400"
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/tiles/*" >/dev/null
echo "타일 올림: s3://${WEB_BUCKET}/tiles"
