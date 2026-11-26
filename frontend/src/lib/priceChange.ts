/** 같은 단지·면적·층 앞 거래와 비교한 오르내림(순수 함수, 2026-11-26). 앞 거래가 없으면 null(표시 안 함). */
export type ChangeTier = "flat" | "small" | "mid" | "big";

export interface PriceChange {
  dir: "up" | "down" | "flat";
  pct: number; // 소수 한 자리 반올림, 절댓값
  tier: ChangeTier;
}

/** 변화 크기 단계: 3% 미만 작게, 3~10% 중간, 10% 이상 크게(화살표가 커지고 튄다) */
export function priceChange(price: number, prev: number | null | undefined): PriceChange | null {
  if (prev == null || prev <= 0) return null;
  const raw = ((price - prev) / prev) * 100;
  const pct = Math.round(Math.abs(raw) * 10) / 10;
  if (pct === 0) return { dir: "flat", pct: 0, tier: "flat" };
  const tier: ChangeTier = pct < 3 ? "small" : pct < 10 ? "mid" : "big";
  return { dir: raw > 0 ? "up" : "down", pct, tier };
}

/** 같은 단지·면적·층 묶음에서 가장 최근 거래인가(그 거래의 오르내림만 색, 나머지는 회색). 목록 안 기준 */
export function latestInUnit<T extends { deal_date: string; area_m2: number | null; floor: number | null; complex_name?: string | null }>(
  rows: readonly T[],
): Set<T> {
  const best = new Map<string, T>();
  for (const r of rows) {
    const k = `${r.complex_name ?? ""}|${r.area_m2 == null ? "" : Math.round(r.area_m2)}|${r.floor ?? ""}`;
    const cur = best.get(k);
    if (!cur || r.deal_date > cur.deal_date) best.set(k, r);
  }
  return new Set(best.values());
}
