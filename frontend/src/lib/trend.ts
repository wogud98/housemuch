/**
 * 시세 추이 꺾은선 그래프 계산 (그리기 없이 숫자만). 화면 컴포넌트: components/TrendChart.tsx
 */

export interface Point {
  label: string; // x축 표시(예: "10월")
  value: number | null; // null이면 그 달은 선을 끊는다(데이터 부족)
  full?: string; // 마우스를 올렸을 때·화면 읽기용 전체 이름(예: "2025년 9월"). 없으면 label
}

/** x축 글자를 몇 칸마다 보여 줄지: 최대 7개 정도만(18개월이면 3칸마다). 마지막 점은 항상 보인다. */
export function labelEvery(n: number, maxLabels = 7): number {
  return Math.max(1, Math.ceil(n / maxLabels));
}

/**
 * 월 이름을 찍을 칸(순번 집합). 마지막 달에서 거꾸로 같은 간격으로 고른다:
 * 예전엔 "앞에서 N칸마다 + 마지막 달"이라 마지막 바로 앞 칸과 글자가 붙었다(9월·10월 겹침, 2026-11-26)
 */
export function labelIndices(n: number, maxLabels = 7): Set<number> {
  const every = labelEvery(n, maxLabels);
  const out = new Set<number>();
  for (let i = n - 1; i >= 0; i -= every) out.add(i);
  return out;
}

/** 첫 값 대비 마지막 값 변화율(%, 소수 한 자리). 값이 둘 미만이면 null */
export function periodChange(values: readonly (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  if (v.length < 2 || v[0] === 0) return null;
  return Math.round(((v[v.length - 1] - v[0]) / v[0]) * 1000) / 10;
}

/** "202509" → "2025년 9월" */
export function fullMonth(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(4))}월`;
}

/** 최소~최대를 포함하는 보기 좋은 눈금 값(예: 1,200만 / 1,300만 / 1,400만). */
export function niceTicks(min: number, max: number, count = 3): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) {
    // 값이 하나뿐이면 위아래로 5% 여유를 둔다
    const pad = Math.abs(min) * 0.05 || 1;
    min -= pad;
    max += pad;
  }
  const rawStep = (max - min) / Math.max(1, count - 1);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rawStep) ?? rawStep;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.round(v));
  return ticks;
}

/**
 * SVG path 문자열. 값이 없는 달은 선을 끊는다("M"으로 새로 시작).
 * x: 0 ~ width를 점 개수로 고르게 나눈다. y: domain [lo, hi]를 height ~ 0으로(위가 큰 값).
 */
export function linePath(
  points: readonly Point[],
  width: number,
  height: number,
  [lo, hi]: readonly [number, number],
): string {
  const xs = xPositions(points.length, width);
  const y = (v: number) => (hi === lo ? height / 2 : height - ((v - lo) / (hi - lo)) * height);
  let d = "";
  let pen = false;
  points.forEach((p, i) => {
    if (p.value === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${xs[i].toFixed(1)},${y(p.value).toFixed(1)}`;
    pen = true;
  });
  return d;
}

export function xPositions(n: number, width: number): number[] {
  if (n <= 1) return [width / 2];
  return Array.from({ length: n }, (_, i) => (i / (n - 1)) * width);
}

/** "202610" → "10월". 해가 바뀌는 1월이나 첫 점은 "26.1월"처럼 연도를 붙인다. */
export function monthLabel(ym: string, isFirst: boolean): string {
  const month = Number(ym.slice(4));
  return isFirst || month === 1 ? `${ym.slice(2, 4)}.${month}월` : `${month}월`;
}
