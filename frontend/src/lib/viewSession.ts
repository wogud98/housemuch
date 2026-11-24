/**
 * 새로고침해도 보던 화면 그대로(사용자 결정 2026-11-24): 지도 위치·확대·회전·기울기, 고른 지역, 모드, 주택 유형을
 * 이 탭의 sessionStorage에 둔다(탭을 닫으면 사라짐, 개인정보 없음).
 * 같은 탭에서 처음 로딩 화면을 이미 봤는지도 여기서 기억한다(두 번째부터는 큰 로딩 화면 대신 작은 표시).
 */
import type { HousingType } from "@/lib/api";
import { KOREA_MAX_BOUNDS } from "@/lib/config";

export interface SavedView {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
  code: string | null;
  name: string | null;
  mode: "price" | "budget";
  housingType: HousingType;
}

const KEY = "hm.view.v1";
export const SEEN_SPLASH_KEY = "hm.seenSplash";
const TYPES: readonly HousingType[] = ["apartment", "officetel", "row_house", "detached"];

const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;

/** 저장된 글을 읽는다. 형식이 다르거나 범위를 벗어나면 null(처음 화면) */
export function parseSavedView(raw: string | null): SavedView | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const [[w, s], [e, n]] = KOREA_MAX_BOUNDS;
    const c = Array.isArray(v.center) ? v.center : [];
    const lng = num(c[0], w, e);
    const lat = num(c[1], s, n);
    const zoom = num(v.zoom, 0, 22);
    if (lng === null || lat === null || zoom === null) return null;
    const code = typeof v.code === "string" && /^\d{10}$/.test(v.code) ? v.code : null;
    return {
      center: [lng, lat],
      zoom,
      bearing: num(v.bearing, -360, 360) ?? 0,
      pitch: num(v.pitch, 0, 85) ?? 0,
      code,
      name: code && typeof v.name === "string" ? v.name.slice(0, 60) : null,
      mode: v.mode === "budget" ? "budget" : "price",
      housingType: TYPES.includes(v.housingType as HousingType) ? (v.housingType as HousingType) : "apartment",
    };
  } catch {
    return null;
  }
}

export function loadSavedView(): SavedView | null {
  try {
    return parseSavedView(window.sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveView(v: SavedView): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // 저장소를 못 쓰면 새로고침 때 처음 화면
  }
}

export function hasSeenSplash(): boolean {
  try {
    return window.sessionStorage.getItem(SEEN_SPLASH_KEY) === "1";
  } catch {
    return false;
  }
}

export function markSplashSeen(): void {
  try {
    window.sessionStorage.setItem(SEEN_SPLASH_KEY, "1");
  } catch {
    // 무시
  }
}
