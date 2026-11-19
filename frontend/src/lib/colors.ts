/**
 * 지도 색 규칙 (ADR-0003: 분위수 7단계).
 *
 * 경계값(breaks)은 서버(/stats)가 계산해서 준다. 화면은 같은 규칙으로 단계를 고르기만 한다.
 * 규칙: 값 v의 단계 = breaks 중 v보다 작거나 같은 경계의 개수 (backend app/domain/color_scale.py와 같다)
 */

/** 옅은 노랑 → 진한 적갈색. 값이 높을수록 진하다. 밝은·어두운 배경 모두에서 구분되도록 고른 7단계. */
export const PRICE_RAMP = [
  "#fff3c4",
  "#fddc8a",
  "#fbb45c",
  "#f1873f",
  "#dc5b2e",
  "#b53a24",
  "#7f2419",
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
