/**
 * 확대 단계 눈금(사용자 요청 2026-11-27): 지금 확대가 어느 단계(시·도 / 시·군·구 / 읍·면·동 / 단지·3D)인지 보이게.
 * 단계 경계는 지도가 실제로 쓰는 값을 그대로 가져온다(색칠 단계 LEVEL_ZOOM, 단지 마커·3D 시작 COMPLEX_MIN_ZOOM) —
 * 기준이 바뀌면 눈금도 따라 바뀐다. 순수 함수만 둔다(테스트).
 */
import { LEVEL_ZOOM } from "@/lib/levels";
import { AUTO_3D_ZOOM } from "@/lib/mapStyle";

/** 단지 마커·생활 시설이 보이고 3D로 기울기 시작하는 확대(지도 코드와 눈금이 함께 쓴다) */
export const COMPLEX_MIN_ZOOM = AUTO_3D_ZOOM;

/** 눈금에 그리는 범위: 한반도 전체(약 5)부터 골목 단위(18)까지. 밖의 값은 양 끝에 붙인다 */
export const ZOOM_SCALE = { min: 5, max: 18 } as const;

export type ZoomStageKey = "sido" | "sigungu" | "dong" | "complex";
export interface ZoomStage {
  key: ZoomStageKey;
  label: string;
  hint: string; // 이 단계에서 보이는 것
  from: number;
  to: number;
}

export const ZOOM_STAGES: readonly ZoomStage[] = [
  { key: "sido", label: "시·도", hint: "시·도 색", from: ZOOM_SCALE.min, to: LEVEL_ZOOM.sigungu.min },
  { key: "sigungu", label: "시·군·구", hint: "시·군·구 색", from: LEVEL_ZOOM.sigungu.min, to: LEVEL_ZOOM.dong.min },
  { key: "dong", label: "읍·면·동", hint: "읍·면·동 색", from: LEVEL_ZOOM.dong.min, to: COMPLEX_MIN_ZOOM },
  { key: "complex", label: "단지·3D", hint: "단지 마커·생활 시설·3D 건물", from: COMPLEX_MIN_ZOOM, to: ZOOM_SCALE.max },
];

/** 확대 → 눈금 위 높이 비율(0 = 아래 끝 시·도, 1 = 위 끝) */
export function zoomFraction(zoom: number): number {
  const t = (zoom - ZOOM_SCALE.min) / (ZOOM_SCALE.max - ZOOM_SCALE.min);
  return Math.min(1, Math.max(0, t));
}

export function stageAt(zoom: number): ZoomStage {
  return ZOOM_STAGES.find((s) => zoom < s.to) ?? ZOOM_STAGES[ZOOM_STAGES.length - 1];
}

/**
 * 단계 이름을 눌러 이동할 때의 확대: 그 단계에서 가장 축소된 확대(사용자 결정 2026-11-27).
 * 경계에 딱 붙으면 아래 단계로 읽힐 수 있어 조금 안쪽으로(lib/levels clampZoomToLevel과 같은 0.01)
 */
export function stageEntryZoom(stage: ZoomStage): number {
  return stage.from + 0.01;
}
