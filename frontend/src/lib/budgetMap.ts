/**
 * "살 수 있는 곳" 히트맵(사용자 결정 2026-11-24): 지역마다 최근 12개월 거래 중 내 최대 집값 이하로 거래된 비율로 칠한다.
 * 지역 중위값 하나로 판정하면 축소해 볼 때 안쪽의 살 수 있는 동네가 가려져서, 어느 단계든 같은 기준(거래 비율)을 쓴다.
 * 같은 예산이라도 규제지역(LTV 40%)·수도권·지방(LTV 70%)의 최대 집값이 달라서, 서버가 거래마다 자기 구분의 값과 비교한다.
 */
import type { AffordableStats, RegulatedArea } from "@/lib/api";
import { NO_DATA_COLOR } from "@/lib/colors";
import type { SwatchFill } from "@/lib/pattern";

export type AreaClass = "regulated" | "capital" | "local";

export const OVER_BUDGET_COLOR = "#c7c7cc"; // 예산 안 거래 없음(회색)
/**
 * 예산 안 거래 없음의 칠. 평소엔 회색. 색 구분 돕기(lib/colorAssist)면 아주 옅은 바탕 + 회색 점무늬:
 * 회색은 옅은 테마 색과 밝기가 비슷해 색을 못 가리면 "조금 있음"과 헷갈린다. 점무늬는 지도(무늬 레이어)와 범례가 같이 쓴다
 */
const OVER_BUDGET_ASSIST: SwatchFill = { color: "#f4f4f6", pattern: { kind: "dots", ink: "#6e6e73", alpha: 1 } };
export const overBudgetFill = (assist: boolean): SwatchFill => (assist ? OVER_BUDGET_ASSIST : { color: OVER_BUDGET_COLOR });

/**
 * 예산 안 거래 비율 단계(이상). 색은 살 수 있는 곳 테마에서 받는다(lib/mapTheme budgetSteps, 단계마다 한 색, 옅음 → 진함).
 * 기본 테마(초록)는 연한 초록에서 진한 초록
 */
export const SHARE_STEPS: readonly { from: number; label: string }[] = [
  { from: 0.0001, label: "25% 미만" },
  { from: 0.25, label: "25%~" },
  { from: 0.5, label: "50%~" },
  { from: 0.75, label: "75%~" },
];
/** 구분별 대표 지역 코드(최대 집값을 구분마다 한 번씩 계산할 때 쓴다). 인천·부산은 규제지역이 아니다(규칙 파일 기준) */
export const CLASS_SAMPLE_CODE: Record<AreaClass, string> = {
  regulated: "1100000000",
  capital: "2800000000",
  local: "2600000000",
};

const CAPITAL_PREFIXES = ["11", "28", "41"];

/** 법정동 코드 → 규제지역 / 수도권 / 지방 (규제지역 목록은 서버 규칙 파일에서 받은 것) */
export function areaClassOf(code: string, regulated: readonly Pick<RegulatedArea, "prefix">[]): AreaClass {
  if (regulated.some((r) => code.startsWith(r.prefix))) return "regulated";
  if (CAPITAL_PREFIXES.some((p) => code.startsWith(p))) return "capital";
  return "local";
}

export interface Affordability {
  maxByClass: Record<AreaClass, number>; // 면적 제한 없이 살 수 있는 최대 집값(은행·보금자리론 중 큰 것)
  minAreaM2: number | null; // 이 면적 이상 거래만(null = 전체)
  // 면적 상한이 있는 정책대출(디딤돌 85㎡)로 더 비싼 집까지 되면: 그 크기 이하 거래만 이 값까지(없으면 null)
  capped: { maxByClass: Record<AreaClass, number>; areaM2: number } | null;
}

/** 예산 안 거래가 없는 비율인가(가장 낮은 단계에도 못 미침). 거래가 적어 비율이 없으면(null) 아님 */
const isOverBudget = (share: number | null): share is number => share !== null && share < SHARE_STEPS[0].from;

/**
 * 비율 → 색(steps: SHARE_STEPS 단계마다 한 색). 거래가 적어 비율이 없으면 칠하지 않는다(빗금 그대로).
 * over = 예산 안 거래 없음의 색(색 구분 돕기면 옅은 바탕, overBudgetFill)
 */
export function shareColor(share: number | null, steps: readonly string[], over: string = OVER_BUDGET_COLOR): string {
  if (share === null) return NO_DATA_COLOR;
  let color = over;
  SHARE_STEPS.forEach((step, i) => {
    if (share >= step.from) color = steps[i];
  });
  return color;
}

/**
 * MapLibre fill-color 식 + 예산 안 거래가 있는 지역 수(범례용) + 예산 안 거래 없는 지역 코드(색 구분 돕기 점무늬 레이어가 덮는 곳)
 */
export function buildShareExpression(
  stats: Pick<AffordableStats, "items">,
  steps: readonly string[],
  assist = false,
): { expression: unknown[]; inside: number; total: number; overCodes: string[] } {
  let inside = 0;
  let total = 0;
  const over = overBudgetFill(assist).color;
  const overCodes: string[] = [];
  const pairs = stats.items.flatMap((item) => {
    if (item.share === null) return [];
    total += 1;
    if (item.share > 0) inside += 1;
    if (isOverBudget(item.share)) overCodes.push(item.code);
    return [item.code, shareColor(item.share, steps, over)];
  });
  if (pairs.length === 0) return { expression: ["literal", NO_DATA_COLOR], inside, total, overCodes };
  return { expression: ["match", ["get", "code"], ...pairs, NO_DATA_COLOR], inside, total, overCodes };
}
