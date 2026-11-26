import { NO_DATA_COLOR } from "@/lib/colors";
import type { RegionLevel } from "@/lib/api";

export type FillMode = "price" | "budget";
export type ExprCache = Partial<Record<RegionLevel, unknown>>;

/**
 * 한 단계 레이어에 칠할 색(순수 함수, 2026-11-26 색칠 한 곳으로 정리).
 * 지금 모드의 색만 쓴다. 그 모드의 색을 아직 못 받았으면 빈 색 — 다른 모드의 색을 절대 남기지 않는다.
 */
export function fillFor(mode: FillMode, level: RegionLevel, price: ExprCache, budget: ExprCache): unknown {
  return (mode === "budget" ? budget[level] : price[level]) ?? NO_DATA_COLOR;
}
