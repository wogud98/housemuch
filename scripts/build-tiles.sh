#!/usr/bin/env bash
# 행정구역 경계 지도 타일(PMTiles) 만들기 (ADR-0003).
#   1) 브이월드에서 전국 경계를 받아 build/regions.geojsonl 로 저장 (backend/.env 의 VWORLD_API_KEY 필요)
#   2) tippecanoe 로 frontend/public/tiles/regions.pmtiles 생성
#      경계 단순화: 3D가 시작되는 14단계만 세밀하게, 그보다 축소한 단계는 강하게 단순화(-S 20, low-detail 10)해
#      곧은 선으로 그린다. 세밀한 경계를 축소 화면에 그리면 잔 지그재그가 겹쳐 선이 뿌옇게 보였다(사용자 지적, 2026-11-23).
#      덕분에 파일도 17MB → 6MB.
#   3) 같은 경계를 DB(regions.geom)에 저장 (DB 컨테이너 필요)
#   4) OpenStreetMap 지하철·광역철도 노선 → frontend/public/tiles/subway.pmtiles
# 결과 파일은 생성물이라 git에 넣지 않는다(.gitignore). 배포 때 S3에 올린다.
# 필요 도구: tippecanoe (brew install tippecanoe)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

mkdir -p build frontend/public/tiles
if [[ "${SKIP_DOWNLOAD:-}" != "1" ]]; then
  (cd backend && uv run python -m app.workers.cli export-boundaries --out ../build/regions.geojsonl)
fi

# 옵션 설명
#  -Z0 -z13                     : 확대 0~13단계 타일을 만든다(도형마다 붙은 minzoom/maxzoom이 더 좁힌다)
#  --detect-shared-borders      : 이웃 지역이 공유하는 경계선을 똑같이 단순화해 틈이 생기지 않게 한다
#  --coalesce-densest-as-needed : 타일 용량이 넘치면 작은 도형을 합쳐 줄인다(도형을 버리지 않는다)
#  --extend-zooms-if-still-dropping : 그래도 넘치면 더 확대된 단계에서 보이게 한다
#  -P                           : 줄 단위 GeoJSON을 병렬로 읽는다
tippecanoe -o frontend/public/tiles/regions.pmtiles --force \
  -Z0 -z14 -P \
  --detect-shared-borders \
  -S 20 --low-detail=10 --simplify-only-low-zooms \
  --coalesce-densest-as-needed --extend-zooms-if-still-dropping \
  --name "housemuch regions" \
  --attribution '<a href="https://www.vworld.kr" target="_blank">브이월드</a>' \
  build/regions.geojsonl

ls -lh frontend/public/tiles/regions.pmtiles

# 4) 지하철·광역철도 노선(노선 색 포함): OpenStreetMap → subway.pmtiles (배경 지도에는 노선 색 정보가 없다)
(cd backend && uv run python -m app.workers.cli export-subway --out ../build/subway.geojsonl)
tippecanoe -o frontend/public/tiles/subway.pmtiles --force -Z8 -z15 -P \
  --no-feature-limit --no-tile-size-limit --no-line-simplification \
  --name "housemuch subway" --attribution '© OpenStreetMap contributors' \
  build/subway.geojsonl
ls -lh frontend/public/tiles/subway.pmtiles

# 3) 같은 경계를 DB(regions.geom)에도 넣는다: 검색 결과로 지도를 이동할 범위, 공간 질의에 쓴다
(cd backend && uv run python -m app.workers.cli load-boundaries --path ../build/regions.geojsonl)
