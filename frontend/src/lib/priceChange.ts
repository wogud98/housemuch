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

/**
 * 오르내림 색(칩·근거 상자·추이 그래프의 기간 변화가 같이 쓴다). 국내 시세 표기 관례: 오름 빨강, 내림 파랑.
 * 색 구분 돕기(lib/colorAssist): 빨강·파랑은 적색맹에서 빨강이 어둡게 묻혀서, 색각 이상이 있어도 구분되는
 * Okabe–Ito 주황(오름)·파랑(내림)으로. 화살표 모양(▲▼)은 그대로라 방향은 모양으로도 읽힌다
 */
export interface ChangeTone {
  arrow: string; // 화살표 채움
  text: string; // 글자
  bg: string; // 칩 바탕
}
const CHANGE_TONES: Record<"normal" | "assist", Record<"up" | "down", ChangeTone>> = {
  normal: {
    up: { arrow: "#ff3b30", text: "#c4001a", bg: "rgba(255,59,48,0.12)" },
    down: { arrow: "#0a84ff", text: "#0050a8", bg: "rgba(10,132,255,0.12)" },
  },
  assist: {
    up: { arrow: "#d55e00", text: "#a14400", bg: "rgba(213,94,0,0.14)" },
    down: { arrow: "#0072b2", text: "#00527f", bg: "rgba(0,114,178,0.13)" },
  },
};
/** 같은 묶음의 최근 거래가 아닌 오르내림(회색) */
export const MUTED_TONE: ChangeTone = { arrow: "#aeaeb2", text: "#8e8e93", bg: "rgba(118,118,128,0.1)" };

export function changeTone(dir: "up" | "down", assist: boolean): ChangeTone {
  return CHANGE_TONES[assist ? "assist" : "normal"][dir];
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

/** 두 날짜 사이를 "1년 2개월"·"5개월"처럼(앞 거래와 몇 달 차이인지 근거 상자에 함께) */
export function gapLabel(from: string, to: string): string {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  let months = (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
  if (months < 1) return "1개월 안";
  const y = Math.floor(months / 12);
  months %= 12;
  return [y ? `${y}년` : "", months ? `${months}개월` : ""].filter(Boolean).join(" ");
}
