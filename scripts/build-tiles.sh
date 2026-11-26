#!/usr/bin/env bash
# 행정구역 경계 지도 타일(PMTiles) 만들기 (ADR-0003).
#   1) 브이월드에서 전국 경계를 받아 build/regions.geojsonl 로 저장 (backend/.env 의 VWORLD_API_KEY 필요)
#   2) tippecanoe 로 frontend/public/tiles/regions.pmtiles 생성
#      경계는 단순화를 더 하지 않는다(강하게 단순화해 보니 지역 경계가 틀어져서 되돌림, 사용자 결정 2026-11-23).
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
  -Z0 -z13 -P \
  --detect-shared-borders \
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

# 5) 재개발·재건축 등 정비구역. 파일은 사람이 받아 경로를 준다. 둘 다 없으면 이 단계는 건너뛴다.
#    서울: 서울시 도시계획사업 「서울플랜+」 UQ120(열린데이터광장 OA-22712, 반기 갱신, 단계 정보 있음) → REDEV_SHP
#    서울 밖: 국토부 연속주제도(브이월드) LSMD_CONT_UD602 정비구역·UD603 재정비촉진지구 시·도별 압축을 푼 폴더
#             → REDEV_NATIONAL_DIR (단계 정보 없음)
#    이미 만든 줄 파일(build/redevelopment*.geojsonl)이 있으면 그것도 함께 타일에 넣는다.
if [[ -n "${REDEV_SHP:-}" ]]; then
  (cd backend && uv run python -m app.workers.cli export-redevelopment --shp "$REDEV_SHP" --out ../build/redevelopment.geojsonl)
fi
if [[ -n "${REDEV_NATIONAL_DIR:-}" ]]; then
  (cd backend && uv run python -m app.workers.cli export-redevelopment --national-dir "$REDEV_NATIONAL_DIR" --out ../build/redevelopment-national.geojsonl)
fi
if [[ -n "${REDEV_SHP:-}${REDEV_NATIONAL_DIR:-}" ]]; then
  shopt -s nullglob
  redev_files=(build/redevelopment*.geojsonl)
  shopt -u nullglob
  tippecanoe -q -o frontend/public/tiles/redevelopment.pmtiles --force -Z10 -z15 -P -l zones \
    --name "housemuch redevelopment" \
    --attribution '서울특별시 도시계획사업(서울플랜+) · 국토교통부 연속주제도' \
    "${redev_files[@]}"
  ls -lh frontend/public/tiles/redevelopment.pmtiles
fi

# 3) 같은 경계를 DB(regions.geom)에도 넣는다: 검색 결과로 지도를 이동할 범위, 공간 질의에 쓴다
(cd backend && uv run python -m app.workers.cli load-boundaries --path ../build/regions.geojsonl)
# 선택 테두리(확대 단계별 바깥 경계)를 미리 계산해 regions.outline에 저장(전 지역 약 5분)
(cd backend && uv run python -m app.workers.cli build-outlines)

# 6) 지도에 띄울 지역 이름 지점(시·도·시·군·구·동마다 1개): 경계 도형에 이름을 붙이면 타일 조각마다 반복돼서 점으로 따로(2026-11-26)
(cd backend && uv run python -m app.workers.cli export-region-labels --out ../build/region-labels.geojsonl)
tippecanoe -q -o frontend/public/tiles/region-labels.pmtiles --force -Z4 -z14 -r1 -l labels \
  --no-feature-limit --no-tile-size-limit --name "housemuch region labels" build/region-labels.geojsonl
ls -lh frontend/public/tiles/region-labels.pmtiles
