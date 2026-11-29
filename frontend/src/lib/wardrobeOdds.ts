/** 상자 확률 한 줄(옷장·상자 아래 공통, 서버가 계산한 값 그대로): "길냥이 40% · 집냥이 30% · 묘신 10% · 꽝 20%" */
export type OddsKey = "stray" | "house" | "divine" | "miss";
const LABEL: Record<OddsKey, string> = { stray: "길냥이", house: "집냥이", divine: "묘신", miss: "꽝" };
const KEYS: readonly OddsKey[] = ["stray", "house", "divine", "miss"];

/** 확률 조각(등급 색 칸을 붙여 그리는 쪽이 쓴다, components/OddsLine). 소수 첫째 자리까지 */
export function oddsParts(odds: Record<string, number>): { key: OddsKey; label: string; pct: number }[] {
  return KEYS.filter((k) => odds[k] != null).map((k) => ({ key: k, label: LABEL[k], pct: Math.round(odds[k] * 1000) / 10 }));
}

export function oddsText(odds: Record<string, number>): string {
  return oddsParts(odds)
    .map((p) => `${p.label} ${p.pct}%`)
    .join(" · ");
}
