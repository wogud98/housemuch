/**
 * 확대 단계(zoom)에 따라 어느 행정구역 단계를 보여 줄지 정한다.
 *
 * 지도 타일(PMTiles)에는 단계마다 들어 있는 확대 범위가 있다(backend app/domain/boundaries.py ZOOM_RANGE):
 *   시·도 0–7, 시·군·구 6–10, 읍·면·동 9–13
 * 화면 전환 기준은 그 범위 안쪽에 둔다. 범위 밖으로 나가면 타일에 도형이 없어 빈 화면이 된다.
 */

import type { RegionLevel } from "./api";

export const LEVEL_ZOOM: Record<RegionLevel, { min: number; max: number }> = {
  sido: { min: 0, max: 7 },
  sigungu: { min: 7, max: 10 },
  dong: { min: 10, max: 24 },
};

export function levelForZoom(zoom: number): RegionLevel {
  if (zoom < LEVEL_ZOOM.sigungu.min) return "sido";
  if (zoom < LEVEL_ZOOM.dong.min) return "sigungu";
  return "dong";
}

export const LEVEL_LABEL: Record<RegionLevel, string> = {
  sido: "시·도",
  sigungu: "시·군·구",
  dong: "읍·면·동",
};

/**
 * 검색으로 고른 지역이 그 단계로 보이도록 확대 정도를 범위 안으로 맞춘다.
 * 예: 넓은 읍·면을 골라 경계에 맞춘 확대가 9.2라면, 읍·면·동 단계가 보이는 10으로 올린다.
 */
export function clampZoomToLevel(level: RegionLevel, zoom: number): number {
  const { min, max } = LEVEL_ZOOM[level];
  // 동은 13.4에서 멈춘다: 시세 색이 가장 진하고 3D(14~) 전이라, 검색으로 이동한 뒤 색이 옅어 "안 보이던" 문제를 막는다(2026-11-23)
  const upper = level === "dong" ? 13.4 : max - 0.01;
  return Math.min(Math.max(zoom, min + 0.01), upper);
}
