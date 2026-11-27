/** 상자 확률 한 줄(옷장·상자 아래 공통, 서버가 계산한 값 그대로): "길냥이 40% · 집냥이 30% · 묘신 10% · 꽝 20%" */
const LABEL: Record<string, string> = { stray: "길냥이", house: "집냥이", divine: "묘신", miss: "꽝" };

export function oddsText(odds: Record<string, number>): string {
  return ["stray", "house", "divine", "miss"]
    .filter((k) => odds[k] != null)
    .map((k) => `${LABEL[k]} ${Math.round(odds[k] * 1000) / 10}%`)
    .join(" · ");
}
