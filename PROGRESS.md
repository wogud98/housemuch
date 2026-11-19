# Progress

<!-- 짧게 유지한다. 지난 이력은 git log에 있다. 사실(검증된 것)과 계획을 섞지 않는다. -->

## 현재 상태
- 마지막 갱신: 2026-11-19, Claude Code
- 브랜치: `feat/t006-region-detail` (main ← PR #1–#4 squash 병합 완료)
- 목표: T-006 ① 동네 상세 패널 (다음: ③ 검색, ② 단지 마커)
- 상태: ready-for-review — `/regions/{code}` API와 상세 패널, 실제 데이터로 화면 확인

## 검증된 사실
- 동작함:
  - `GET /stats`: 단계·유형별 대표값 + 분위수 7단계 경계값. 기본 기준 월은 한국 시간 기준 이번 달 이전의 가장 최근 달(사용자 결정). 동 단계 전체 220KB, 0.06초 — 근거: 로컬 실행
  - 브이월드 경계 → PMTiles 17MB(시·도 16, 시·군·구 256, 읍·면·동 5,067). 2026 개편 코드(12) 반영 — 근거: `scripts/build-tiles.sh`, 타일 해독
  - 시세 지도: 시·도(z6) 46개, 읍·면·동(z11) 701개 도형이 그려지고 범례·오류 없음 — 근거: headless Chrome + DevTools Protocol 점검, 스크린샷
  - `./scripts/verify.sh` 통과: backend 110, frontend 20
- 알려진 위험:
  - OpenFreeMap은 무보증 무료 서비스. 배포 전 대안 검토
  - 지도 타일은 생성물이라 다른 컴퓨터에서는 `scripts/build-tiles.sh`(브이월드 키 필요)를 먼저 돌려야 한다
  - 화면 스크린샷 점검 스크립트는 scratchpad에만 있다(저장소에 없음)
  - frontend 개발 의존성 npm audit high 16건(런타임 0건)

## 다음 한 단계
1. 재수집 PR 병합
2. T-006: 동네·단지 상세 패널, 추이 그래프, 주소 검색

## 막힌 점 / 결정 필요
없음
