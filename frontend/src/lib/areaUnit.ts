"use client";

import { useSyncExternalStore } from "react";

/**
 * 면적 표기 단위(사용자 요청 2026-11-26): ㎡ 또는 평(전용면적 기준, 1평 = 3.3058㎡).
 * 한 번 고르면 모든 패널이 함께 바뀌고 이 브라우저에 기억한다. 거르기·비교는 늘 ㎡로 한다(표기만 바뀜).
 */
export type AreaUnit = "m2" | "py";
const KEY = "hm.areaUnit";
const PYEONG_M2 = 3.3058;
let unit: AreaUnit | null = null;
const listeners = new Set<() => void>();

/** 반올림한 ㎡(거르기 기준 값) → 화면 글자 */
export function formatArea(m2: number, u: AreaUnit): string {
  return u === "py" ? `${Math.round(m2 / PYEONG_M2)}평` : `${m2}㎡`;
}

function read(): AreaUnit {
  if (unit === null) {
    try {
      unit = window.localStorage.getItem(KEY) === "py" ? "py" : "m2";
    } catch {
      unit = "m2";
    }
  }
  return unit;
}

export function setAreaUnit(u: AreaUnit): void {
  unit = u;
  try {
    window.localStorage.setItem(KEY, u);
  } catch {
    // 저장 실패는 무시(이번 방문 동안만)
  }
  listeners.forEach((l) => l());
}

export function useAreaUnit(): AreaUnit {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => "m2",
  );
}
