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


/** 법정동 코드 10자리 → 단계(서버 domain/housing.level_of와 같은 규칙). 시·도 XX00000000, 시·군·구 XXXXX00000, 읍·면·동 XXXXXXXX00 */
export function levelOfCode(code: string): RegionLevel | "ri" {
  if (code.endsWith("00000000")) return "sido";
  if (code.endsWith("00000")) return "sigungu";
  if (code.endsWith("00")) return "dong";
  return "ri";
}

/**
 * 읍·면·동으로 이동할 때의 확대(사용자 결정 2026-11-27: 동마다 확대가 달라 들쭉날쭉 → 일관되게).
 * 단지 마커·생활 시설이 보이는 단계(14 이상)로 고정하고, 동이 크면 그 가운데를 보여 준다. 시·도·시·군·구는 경계 전체에 맞춘다.
 */
export const DONG_VIEW_ZOOM = 14.5;

export function regionViewZoom(code: string, fittedZoom: number): number {
  return levelOfCode(code) === "dong" ? DONG_VIEW_ZOOM : Math.min(fittedZoom, 16);
}
