/**
 * "살 수 있는 곳" 지도 색칠: 동네 시세(대표 면적 기준 집값)가 그 동네에 적용되는 최대 집값 안이면 초록, 넘으면 회색.
 * 같은 예산이라도 규제지역(LTV 40%)·수도권·지방(LTV 70%)의 최대 집값이 달라서, 동네마다 자기 구분의 값과 비교한다.
 */
import type { MapStats, RegulatedArea } from "@/lib/api";
import { NO_DATA_COLOR } from "@/lib/colors";

export type AreaClass = "regulated" | "capital" | "local";

export const AFFORDABLE_COLOR = "#30a46c"; // 예산 안(초록)
export const OVER_BUDGET_COLOR = "#c7c7cc"; // 예산을 넘음(회색)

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

/** 동네 대표 집값: ㎡당 중위가 x 면적, 단독·다가구는 거래가 중위값 그대로 */
export function representativePrice(value: number, metric: MapStats["metric"], areaM2: number): number {
  return metric === "median_per_m2" ? value * areaM2 : value;
}

export interface Affordability {
  maxByClass: Record<AreaClass, number>;
  areaM2: number;
}

/** MapLibre fill-color 식 + 예산 안 지역 수(범례용) */
export function buildAffordableExpression(
  stats: Pick<MapStats, "items" | "metric">,
  regulated: readonly Pick<RegulatedArea, "prefix">[],
  a: Affordability,
): { expression: unknown[]; inside: number; total: number } {
  if (stats.items.length === 0) return { expression: ["literal", NO_DATA_COLOR], inside: 0, total: 0 };
  let inside = 0;
  let total = 0;
  const pairs = stats.items.flatMap((item) => {
    if (item.value === null) return []; // 거래가 적어 시세가 없는 곳은 칠하지 않는다(빗금 그대로)
    total += 1;
    const ok = representativePrice(item.value, stats.metric, a.areaM2) <= a.maxByClass[areaClassOf(item.code, regulated)];
    if (ok) inside += 1;
    return [item.code, ok ? AFFORDABLE_COLOR : OVER_BUDGET_COLOR];
  });
  if (pairs.length === 0) return { expression: ["literal", NO_DATA_COLOR], inside, total };
  return { expression: ["match", ["get", "code"], ...pairs, NO_DATA_COLOR], inside, total };
}
