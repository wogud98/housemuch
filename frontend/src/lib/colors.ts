/**
 * 지도 색 규칙 (ADR-0003: 분위수 7단계).
 *
 * 경계값(breaks)은 서버(/stats)가 계산해서 준다. 화면은 같은 규칙으로 단계를 고르기만 한다.
 * 규칙: 값 v의 단계 = breaks 중 v보다 작거나 같은 경계의 개수 (backend app/domain/color_scale.py와 같다)
 */

/**
 * 지도 색 체계(사용자가 테마 창에서 고른다, 2026-11-23). 모두 한 방향 단계: 옅을수록 낮은 값, 진할수록 높은 값.
 * 붉은 계열은 제외(사용자). 시세는 바다가 청록이라 청록·초록 계열을 쓰지 않고, 초록은 살 수 있는 곳 기본색으로만 쓴다.
 * - amber: 회색빛 베이지 → 앰버 → 진한 갈색. 차분하면서 칙칙하지 않게
 * - cobalt: 연하늘 → 남색. 시원함. 이 색일 때는 선택 테두리를 오렌지로 바꾼다(mapTheme.themeSelectionColor)
 * - graphite(기본, 사용자 결정 2026-11-23): 따뜻한 회색(붉은 기 한 방울). 도로·글자가 가장 잘 읽힘
 * - cvd(색각 친화): cividis — 적록·청황 색각 이상이 있어도 단계가 구분되도록 설계된 과학용 색 체계.
 *   옅은 노랑 → 진한 남색, 밝기가 차례로 바뀌어 색을 못 가려도 밝기로 순서가 읽힌다.
 */
export const RAMPS = {
  // 순서 = 테마 창에 보이는 순서. 기본(그라파이트)이 맨 앞(사용자 결정 2026-11-27)
  graphite: ["#eeeaea", "#d0c8c8", "#b1a8a8", "#908686", "#716665", "#534747", "#362a2a"],
  amber: ["#f3efe9", "#e2d6c4", "#d4b98f", "#c99a55", "#b5792e", "#8a5620", "#5a3818"],
  // 단계 차이를 넓힘(비슷해 보인다는 지적, 2026-11-23): 아주 옅은 하늘 → 거의 남흑
  cobalt: ["#eef5ff", "#c2dafb", "#8bb8f2", "#5592e6", "#2b6ed6", "#1849a6", "#0a2766"],
  cvd: ["#fee838", "#d4c15b", "#aea371", "#8a8678", "#666970", "#3f4c6b", "#00224e"],
  // 살 수 있는 곳 기본(2026-11-24부터 쓰던 초록 4단계가 1·3·4·6번째, 사이를 채움. lib/mapTheme budgetSteps)
  green: ["#e6f4eb", "#c4e8d1", "#a5dcba", "#86cfa2", "#3fae6f", "#2e9c60", "#1d8a52"],
} as const satisfies Record<string, readonly string[]>;

export type RampKey = keyof typeof RAMPS;
export const RAMP_KEYS = Object.keys(RAMPS) as RampKey[];
/**
 * 테마 창에 보이는 색 체계(모드마다, 사용자 결정 2026-11-27: 살 수 있는 곳도 테마를 따로 고른다). 맨 앞이 기본.
 * 살 수 있는 곳에는 회색 계열(그라파이트)을 두지 않는다: "예산 안 거래 없음"을 회색으로 칠해 구분이 안 된다
 */
export const PRICE_RAMP_KEYS: readonly RampKey[] = ["graphite", "amber", "cobalt", "cvd"];
export const BUDGET_RAMP_KEYS: readonly RampKey[] = ["green", "amber", "cobalt"];
export const RAMP_LABEL: Record<RampKey, string> = {
  graphite: "그라파이트",
  amber: "앰버",
  cobalt: "코발트",
  cvd: "색각 친화",
  green: "초록",
};
export const DEFAULT_RAMP: RampKey = "graphite";

/** 기본 색 체계(예전 코드·테스트와의 호환용 이름). */
export const PRICE_RAMP: readonly string[] = RAMPS[DEFAULT_RAMP];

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

export function colorFor(value: number | null, breaks: readonly number[], ramp: readonly string[] = PRICE_RAMP): string {
  if (value === null) return NO_DATA_COLOR;
  // 경계값이 없으면(지역이 너무 적거나 값이 모두 같으면) 가운데 색 하나로 칠한다.
  if (breaks.length === 0) return ramp[3];
  // breaks가 6개보다 적을 수 있다(같은 경계가 합쳐진 경우). 단계 수에 맞춰 색을 고르게 펼친다.
  const step = (ramp.length - 1) / breaks.length;
  return ramp[Math.round(classOf(value, breaks) * step)];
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
export function buildFillColorExpression(
  items: readonly StatItem[],
  breaks: readonly number[],
  ramp: readonly string[] = PRICE_RAMP,
): unknown[] {
  if (items.length === 0) return ["literal", NO_DATA_COLOR];
  const pairs = items.flatMap((item) => [item.code, colorFor(item.value, breaks, ramp)]);
  return ["match", ["get", "code"], ...pairs, NO_DATA_COLOR];
}

/** 3,456,000,000 → "34.6억", 85,000,000 → "8,500만" (범례·툴팁용) */
export function formatKrw(won: number): string {
  if (won === 0) return "0"; // "0만"이 아니라 0(그래프 세로축 0 등, 2026-11-26)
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

/** 원 → "5억 2,300만" 처럼 억·만 단위로(대출 계산 결과처럼 정확히 보여야 할 때). 만 원 아래는 버린다. */
export function formatKrwExact(won: number): string {
  if (won === 0) return "0";
  const man = Math.floor(won / 10_000);
  const eok = Math.floor(man / 10_000);
  const rest = man % 10_000;
  if (eok === 0) return `${rest.toLocaleString("ko-KR")}만`;
  return rest === 0 ? `${eok}억` : `${eok}억 ${rest.toLocaleString("ko-KR")}만`;
}
