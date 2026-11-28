"use client";

import { useSyncExternalStore } from "react";

/**
 * 색 구분 돕기(사용자 결정 2026-11-27): 색각 이상 사용자를 위한 사이트 전체 보조 모드.
 * 켜면 색으로만 뜻을 나누던 곳을 모양·무늬·밝기로도 나눈다(재개발 단계, 살 수 있는 곳 "없음", 대출 규제지역 선,
 * 고른 지역 테두리, 가격 오르내림 칩). 바뀌는 색·무늬는 각 영역의 lib(mapStyle·budgetMap·priceChange·pattern)에 있고,
 * 켬/끔은 이 파일 한 곳이 가진다. 테마 창의 켜기 하나로 바꾸고 이 브라우저에 기억한다.
 *
 * 저장값이 없으면 운영체제의 "대비 높이기"(prefers-contrast: more)를 따른다(그 설정이 바뀌면 함께 바뀜).
 * 예전 테마 목록의 "색각 친화" 색 체계는 이 기능으로 옮겼다: 그 색 체계를 골라 둔 사람은 켠 채로 시작하게 한 번 저장한다.
 */
const KEY = "hm.colorAssist";
const CONTRAST_QUERY = "(prefers-contrast: more)";
// 예전 "색각 친화" 선택이 남아 있을 수 있는 자리(lib/mapTheme 저장 키)
const LEGACY_THEME_KEY = "hm.theme";
const LEGACY_RAMP_KEY = "hm.ramp";

/** 저장값("1"/"0", 없으면 null)과 운영체제 설정으로 지금 켜져 있는지 */
export function resolveColorAssist(saved: string | null, prefersMoreContrast: boolean): boolean {
  if (saved === "1") return true;
  if (saved === "0") return false;
  return prefersMoreContrast;
}

/** 예전에 시세 색 체계로 "색각 친화"(cvd)를 골라 두었나(테마 JSON 또는 그보다 옛 색 체계 이름) */
export function isLegacyCvd(themeJson: string | null, ramp: string | null): boolean {
  if (ramp === "cvd") return true;
  if (!themeJson) return false;
  try {
    const t: unknown = JSON.parse(themeJson);
    return !!t && typeof t === "object" && (t as { preset?: unknown }).preset === "cvd";
  } catch {
    return false;
  }
}

let saved: string | null | undefined; // undefined = 아직 안 읽음
const listeners = new Set<() => void>();

function readSaved(): string | null {
  if (saved !== undefined) return saved;
  try {
    const ls = window.localStorage;
    saved = ls.getItem(KEY);
    if (saved === null && isLegacyCvd(ls.getItem(LEGACY_THEME_KEY), ls.getItem(LEGACY_RAMP_KEY))) {
      // 옮긴 값을 바로 저장한다: 나중에 테마를 다시 저장해 cvd 흔적이 사라져도 켜진 채로 남게
      saved = "1";
      ls.setItem(KEY, saved);
    }
  } catch {
    saved = null; // 저장소가 막혀 있으면 운영체제 설정만 따른다
  }
  return saved;
}

function snapshot(): boolean {
  return resolveColorAssist(readSaved(), window.matchMedia(CONTRAST_QUERY).matches);
}

export function setColorAssist(on: boolean): void {
  saved = on ? "1" : "0";
  try {
    window.localStorage.setItem(KEY, saved);
  } catch {
    // 저장이 막혀 있으면 이번 방문 동안만
  }
  listeners.forEach((l) => l());
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  const mq = window.matchMedia(CONTRAST_QUERY);
  mq.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    mq.removeEventListener("change", onChange);
  };
}

/** 색 구분 돕기가 켜져 있나. 서버 그리기(정적 내보내기)에서는 꺼짐, 화면이 뜬 뒤 저장값으로 */
export function useColorAssist(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
