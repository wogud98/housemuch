/**
 * 지도 색 규칙 (ADR-0003: 분위수 7단계).
 *
 * 경계값(breaks)은 서버(/stats)가 계산해서 준다. 화면은 같은 규칙으로 단계를 고르기만 한다.
 * 규칙: 값 v의 단계 = breaks 중 v보다 작거나 같은 경계의 개수 (backend app/domain/color_scale.py와 같다)
 */

/**
 * 옅은 라벤더 → 진한 남보라(인디고). 값이 높을수록 진하다(한 색상, 밝기 순서 = 가격 순서; OKLCH 밝기 0.92 → 0.32).
 * 애플 HIG 방향으로 바꾸며 붉은 계열을 뺐다(사용자 결정, 2026-11-19).
 * 파랑은 배경 지도의 바다색(색상 약 250°)과 겹쳐 땅이 물처럼 보여서 인디고(약 285°)로 정했다(실제 화면 확인).
 * 시설 아이콘(청록·빨강·주황)과도 겹치지 않는다.
 */
export const PRICE_RAMP = [
  "#e3e0fb",
  "#c4bdf4",
  "#a197ea",
  "#7d71dc",
  "#5d4fc6",
  "#43379d",
  "#2b2470",
] as const;

/**
 * 거래가 적어 대표값이 없는 지역(spec AC-1.4). 색칠은 투명으로 두고, 그 위에 빗금 무늬 레이어를 따로 깐다.
 * 회색으로 칠하면 배경 지도의 회색과 구분되지 않기 때문이다(실제 화면에서 확인).
 */
export const NO_DATA_COLOR = "rgba(0,0,0,0)";
/** 범례와 빗금 무늬에 쓰는 선 색 */
export const NO_DATA_STRIPE = "#8c9692";

export function classOf(value: number, breaks: readonly number[]): number {
  return breaks.reduce((n, b) => (value >= b ? n + 1 : n), 0);
}

export function colorFor(value: number | null, breaks: readonly number[]): string {
  if (value === null) return NO_DATA_COLOR;
  // 경계값이 없으면(지역이 너무 적거나 값이 모두 같으면) 가운데 색 하나로 칠한다.
  if (breaks.length === 0) return PRICE_RAMP[3];
  // breaks가 6개보다 적을 수 있다(같은 경계가 합쳐진 경우). 단계 수에 맞춰 색을 고르게 펼친다.
  const step = (PRICE_RAMP.length - 1) / breaks.length;
  return PRICE_RAMP[Math.round(classOf(value, breaks) * step)];
}

export interface StatItem {
  code: string;
  value: number | null;
}

/** 대표값이 있는 지역 코드 목록. 빗금 레이어는 이 목록에 "없는" 지역만 칠한다. */
export function valuedCodes(items: readonly StatItem[]): string[] {
  return items.filter((i) => i.value !== null).map((i) => i.code);
}

/**
 * MapLibre fill-color 표현식을 만든다: ["match", ["get", "code"], 코드1, 색1, 코드2, 색2, ..., 기본색]
 * 지도 타일의 지역 코드(code 속성)와 /stats의 코드를 맞춰 색을 입힌다.
 * 시세가 없는 지역(타일에는 있지만 목록에 없는 곳)은 기본색(투명, 빗금 레이어가 덮음)이 된다.
 */
export function buildFillColorExpression(items: readonly StatItem[], breaks: readonly number[]): unknown[] {
  if (items.length === 0) return ["literal", NO_DATA_COLOR];
  const pairs = items.flatMap((item) => [item.code, colorFor(item.value, breaks)]);
  return ["match", ["get", "code"], ...pairs, NO_DATA_COLOR];
}

/** 3,456,000,000 → "34.6억", 85,000,000 → "8,500만" (범례·툴팁용) */
export function formatKrw(won: number): string {
  if (won >= 100_000_000) {
    const eok = won / 100_000_000;
    return `${eok >= 10 ? Math.round(eok) : eok.toFixed(1)}억`;
  }
  return `${Math.round(won / 10_000).toLocaleString("ko-KR")}만`;
}

/** ㎡당 가격 → 평당 가격. 1평 = 3.3058㎡ (사람들이 익숙한 단위로 함께 보여 준다) */
export function perPyeong(perM2: number): number {
  return perM2 * 3.3058;
}

/** 파이썬 round와 같은 반올림(.5는 짝수 쪽). 서버(color_scale.py)와 경계값을 똑같이 만들려고 쓴다. */
function roundHalfEven(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/**
 * 분위수 경계값: backend app/domain/color_scale.quantile_breaks와 같은 규칙
 * (statistics.quantiles(method="inclusive") → 반올림 → 중복 제거·정렬).
 * 값이 단계 수보다 적거나 모두 같으면 빈 목록(나눌 수 없음).
 */
export function quantileBreaks(values: readonly number[], classes = PRICE_RAMP.length): number[] {
  const data = [...values].sort((a, b) => a - b);
  if (data.length < classes || data[0] === data[data.length - 1]) return [];
  const m = data.length - 1;
  const cuts = new Set<number>();
  for (let i = 1; i < classes; i++) {
    const j = Math.floor((i * m) / classes);
    const delta = (i * m) % classes;
    cuts.add(roundHalfEven((data[j] * (classes - delta) + data[j + 1] * delta) / classes));
  }
  return [...cuts].sort((a, b) => a - b);
}

/** 범례·색 기준: 지금 보이는 지역들끼리 비교(기본) 또는 전국 기준(서버 경계값). */
export type ColorScope = "view" | "nation";

/**
 * 보이는 지역 기준 경계값. 화면 안 지역의 값만으로 다시 나눈다(사용자 요청, 2026-11-19).
 * 나눌 수 없으면(지역이 너무 적음) 전국 경계값을 그대로 쓴다.
 */
export function viewBreaks(
  items: readonly { code: string; value: number | null }[],
  visibleCodes: ReadonlySet<string>,
  nationBreaks: readonly number[],
): { breaks: number[]; scope: ColorScope } {
  const values = items.filter((i) => i.value !== null && visibleCodes.has(i.code)).map((i) => i.value as number);
  const breaks = quantileBreaks(values);
  return breaks.length > 0 ? { breaks, scope: "view" } : { breaks: [...nationBreaks], scope: "nation" };
}
