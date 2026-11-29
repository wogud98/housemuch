import type { HatTier } from "@/lib/api";

/**
 * 옷장 모자 순서(사용자 요청 2026-11-28: 얻은 순서가 아니라 등급 순서): 귀한 등급부터 묘신 → 집냥이 → 길냥이,
 * 등급이 아닌 첫 로그인 선물(수박)은 맨 뒤. 같은 등급 안에서는 서버가 준 순서 그대로(안정 정렬).
 */
export const TIER_ORDER: readonly HatTier[] = ["divine", "house", "stray", "special"];

export function byTier<T extends { tier: HatTier }>(hats: readonly T[]): T[] {
  const rank = (t: HatTier) => {
    const i = TIER_ORDER.indexOf(t);
    return i < 0 ? TIER_ORDER.length : i; // 모르는 등급(서버가 새로 더한 것)은 맨 뒤
  };
  return [...hats].sort((a, b) => rank(a.tier) - rank(b.tier));
}
