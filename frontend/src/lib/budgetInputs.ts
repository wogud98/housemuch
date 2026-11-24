/**
 * 살 수 있는 곳 입력값 보관(사용자 결정 2026-11-24): 로그인해 있는 동안만 이 브라우저에 남기고, 로그아웃·탈퇴·세션 만료로
 * 로그아웃 상태가 확인되면 바로 지운다. 서버에는 보내 저장하지 않는다(AGENTS.md: 소득·자산은 서버에 저장하지 않음).
 */
import type { LoanBuyer, LoanProduct } from "@/lib/api";
import { whenLoggedOut } from "@/lib/session";

export interface BudgetInputs {
  savings: string;
  income: string;
  other: string;
  buyer: LoanBuyer;
  rateInput: string;
  product: LoanProduct;
  years: 30 | 40;
  minArea: 0 | 59 | 84;
}

export const BUDGET_INPUTS_KEY = "hm.budgetInputs.v1";

export const DEFAULT_BUDGET_INPUTS: BudgetInputs = {
  savings: "15000",
  income: "7000",
  other: "0",
  buyer: "no_home",
  rateInput: "",
  product: "variable",
  years: 30,
  minArea: 0,
};

/** 저장된 값을 읽는다. 형식이 다르거나 읽을 수 없으면 기본값 */
export function parseBudgetInputs(raw: string | null): BudgetInputs {
  if (!raw) return DEFAULT_BUDGET_INPUTS;
  try {
    const v = JSON.parse(raw) as Partial<BudgetInputs>;
    const d = DEFAULT_BUDGET_INPUTS;
    const str = (x: unknown, fb: string) => (typeof x === "string" && /^[\d.]*$/.test(x) ? x : fb);
    return {
      savings: str(v.savings, d.savings),
      income: str(v.income, d.income),
      other: str(v.other, d.other),
      buyer: v.buyer === "first_home" || v.buyer === "no_home" ? v.buyer : d.buyer,
      rateInput: str(v.rateInput, d.rateInput),
      product: v.product === "mixed_5y" || v.product === "periodic_5y" || v.product === "variable" ? v.product : d.product,
      years: v.years === 40 ? 40 : 30,
      minArea: v.minArea === 59 || v.minArea === 84 ? v.minArea : 0,
    };
  } catch {
    return DEFAULT_BUDGET_INPUTS;
  }
}

export function loadBudgetInputs(): BudgetInputs {
  try {
    return parseBudgetInputs(window.localStorage.getItem(BUDGET_INPUTS_KEY));
  } catch {
    return DEFAULT_BUDGET_INPUTS;
  }
}

export function saveBudgetInputs(v: BudgetInputs): void {
  try {
    window.localStorage.setItem(BUDGET_INPUTS_KEY, JSON.stringify(v));
  } catch {
    // 저장소를 쓸 수 없으면(사생활 보호 모드 등) 이번 화면에서만 쓴다
  }
}

export function clearBudgetInputs(): void {
  try {
    window.localStorage.removeItem(BUDGET_INPUTS_KEY);
  } catch {
    // 무시
  }
}

// 앱이 뜰 때 한 번 등록: 로그아웃 상태가 확인되면 지운다
if (typeof window !== "undefined") whenLoggedOut(clearBudgetInputs);
