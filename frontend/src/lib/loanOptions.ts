/**
 * 은행 주담대 + 정책대출 비교 결과 다루기(순수 함수, specs/003). 예산 패널·지도 색칠이 함께 쓴다.
 */
import type { HousingType, LoanOptions, LoanOptionsRequest, PolicyHouseType } from "@/lib/api";
import type { AreaClass, Affordability } from "@/lib/budgetMap";
import { chatProfileOf, type SurveyAnswers } from "@/lib/consultSurvey";

/** 지도 주택 유형 → 정책대출 계산의 주택 유형(아파트 LTV·방공제가 다르다) */
export function houseTypeOf(h: HousingType): PolicyHouseType {
  return h === "row_house" ? "rowhouse" : h;
}

/** 입력창 값 + 지역·금리 설정 → 비교 요청 */
export function optionsRequest(
  a: SurveyAnswers,
  base: { region_code: string; rate?: number; product?: LoanOptionsRequest["product"]; years?: 30 | 40 },
  housingType: HousingType,
): LoanOptionsRequest {
  const p = chatProfileOf(a);
  return {
    ...base,
    savings: p.amounts.savings ?? 0,
    annual_income: p.amounts.annual_income ?? 0,
    other_monthly_payment: p.amounts.other_monthly_payment ?? 0,
    situation: { ...p.situation, house_type: houseTypeOf(housingType) },
  };
}

/** 가장 유리한 것(서버가 고른 best): 이름과 최대 집값. 은행이면 "은행 주택담보대출" */
export function bestOf(o: LoanOptions): { key: string; name: string; maxPrice: number } | null {
  if (o.best === "bank" && o.bank) return { key: "bank", name: "은행 주택담보대출", maxPrice: o.bank.max_price };
  const p = o.policy.find((x) => x.key === o.best);
  return p && p.max_price != null ? { key: p.key, name: p.name, maxPrice: p.max_price } : null;
}

/** 가장 유리한 것이 면적 상한 상품이면 그 상한(㎡). 아니면 null */
export function bestAreaCap(o: LoanOptions): number | null {
  return o.policy.find((p) => p.key === o.best)?.max_area_m2 ?? null;
}

/**
 * 지도 색칠용 한 구분의 한도(가능한 것만, 확인 필요는 빼서 부풀리지 않음).
 * open: 면적 제한 없이(은행·보금자리론) 최대 집값. capped: 면적 상한 상품(디딤돌)이 그보다 크면 그 값과 상한.
 */
export function mapLimits(o: LoanOptions): { open: number; capped: { maxPrice: number; areaM2: number } | null } {
  const ok = o.policy.filter((p) => p.status === "ok" && p.max_price != null);
  const open = Math.max(o.bank?.max_price ?? 0, ...ok.filter((p) => p.max_area_m2 == null).map((p) => p.max_price ?? 0));
  const best = ok.filter((p) => p.max_area_m2 != null).sort((x, y) => (y.max_price ?? 0) - (x.max_price ?? 0))[0];
  return {
    open,
    capped: best && (best.max_price ?? 0) > open ? { maxPrice: best.max_price ?? 0, areaM2: best.max_area_m2 ?? 0 } : null,
  };
}

/** 구분별 비교 결과 → 지도 색칠 값. 면적 상한은 구분마다 같지 않으면 좁은 쪽(부풀리지 않음) */
export function affordabilityOf(byClass: Record<AreaClass, LoanOptions>, minAreaM2: number | null): Affordability {
  const classes = Object.keys(byClass) as AreaClass[];
  const limits = Object.fromEntries(classes.map((c) => [c, mapLimits(byClass[c])])) as Record<AreaClass, ReturnType<typeof mapLimits>>;
  const caps = classes.flatMap((c) => (limits[c].capped ? [limits[c].capped.areaM2] : []));
  const maxByClass = Object.fromEntries(classes.map((c) => [c, limits[c].open])) as Record<AreaClass, number>;
  return {
    maxByClass,
    minAreaM2,
    capped:
      caps.length === 0
        ? null
        : {
            areaM2: Math.min(...caps),
            maxByClass: Object.fromEntries(classes.map((c) => [c, limits[c].capped?.maxPrice ?? limits[c].open])) as Record<AreaClass, number>,
          },
  };
}
