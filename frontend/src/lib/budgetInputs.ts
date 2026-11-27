/**
 * 살 수 있는 곳(내 예산) 입력값 보관(사용자 결정 2026-11-24, 2026-11-27 연동 추가).
 * - 연동 안 함(기본): 이 패널만의 값(자산·소득 + 내 정보 조건). 로그인해 있는 동안 이 브라우저에만 남기고 로그아웃하면 지운다.
 * - 연동: 상담 입력창(lib/consultProfile)과 같은 값을 쓴다(그때 answers는 쓰지 않음).
 * 조건 형식은 상담 입력창과 같다(lib/consultSurvey SurveyAnswers): 화면 값↔서버 값 규칙이 한 곳.
 */
import type { LoanProduct } from "@/lib/api";
import { EMPTY_ANSWERS, type SurveyAnswers } from "@/lib/consultSurvey";
import { whenLoggedOut } from "@/lib/session";

export interface BudgetInputs {
  linked: boolean; // 상담 입력창과 연동
  answers: SurveyAnswers; // 연동하지 않을 때 이 패널의 값(금액은 만원 문자열)
  rateInput: string;
  product: LoanProduct;
  years: 30 | 40;
  minArea: 0 | 59 | 84;
}

export const BUDGET_INPUTS_KEY = "hm.budgetInputs.v2";
const OLD_KEY = "hm.budgetInputs.v1"; // 예전 형식(모은 돈·소득·다른 대출·생애최초만)

export const DEFAULT_BUDGET_INPUTS: BudgetInputs = {
  linked: false,
  answers: { ...EMPTY_ANSWERS, home: "no_home", savings: "15000", income: "7000", other: "0" },
  rateInput: "",
  product: "variable",
  years: 30,
  minArea: 0,
};

// 예전에 쉼표를 넣어 저장한 값("1,500")도 숫자로 읽는다(지금 칸은 숫자만 받음)
const isNum = (x: unknown): x is string => typeof x === "string" && /^[\d.,]*$/.test(x);
const num = (x: unknown, fallback: string): string => (isNum(x) ? x.replaceAll(",", "") : fallback);

/** 저장된 값을 읽는다. 형식이 다르거나 읽을 수 없으면 기본값(예전 v1 형식이면 옮겨 읽음) */
export function parseBudgetInputs(raw: string | null, old: string | null = null): BudgetInputs {
  const d = DEFAULT_BUDGET_INPUTS;
  try {
    if (!raw && old) {
      const v = JSON.parse(old) as Record<string, unknown>;
      return {
        ...d,
        answers: {
          ...d.answers,
          savings: num(v.savings, d.answers.savings),
          income: num(v.income, d.answers.income),
          other: num(v.other, d.answers.other),
          first: v.buyer === "first_home" ? "yes" : null,
        },
        rateInput: typeof v.rateInput === "string" && /^[\d.]*$/.test(v.rateInput) ? v.rateInput : "",
        product: v.product === "mixed_5y" || v.product === "periodic_5y" ? v.product : "variable",
        years: v.years === 40 ? 40 : 30,
        minArea: v.minArea === 59 || v.minArea === 84 ? v.minArea : 0,
      };
    }
    if (!raw) return d;
    const v = JSON.parse(raw) as Partial<BudgetInputs>;
    const a = { ...d.answers, ...(v.answers ?? {}) };
    return {
      linked: v.linked === true,
      answers: {
        ...a,
        savings: num(a.savings, d.answers.savings),
        income: num(a.income, d.answers.income),
        other: num(a.other, d.answers.other),
        mine: num(a.mine, ""),
        spouse: num(a.spouse, ""),
      },
      rateInput: typeof v.rateInput === "string" && /^[\d.]*$/.test(v.rateInput) ? v.rateInput : "",
      product: v.product === "mixed_5y" || v.product === "periodic_5y" ? v.product : "variable",
      years: v.years === 40 ? 40 : 30,
      minArea: v.minArea === 59 || v.minArea === 84 ? v.minArea : 0,
    };
  } catch {
    return d;
  }
}

export function loadBudgetInputs(): BudgetInputs {
  try {
    return parseBudgetInputs(window.localStorage.getItem(BUDGET_INPUTS_KEY), window.localStorage.getItem(OLD_KEY));
  } catch {
    return DEFAULT_BUDGET_INPUTS;
  }
}

export function saveBudgetInputs(v: BudgetInputs): void {
  try {
    window.localStorage.setItem(BUDGET_INPUTS_KEY, JSON.stringify(v));
    window.localStorage.removeItem(OLD_KEY);
  } catch {
    // 저장소를 쓸 수 없으면(사생활 보호 모드 등) 이번 화면에서만 쓴다
  }
}

export function clearBudgetInputs(): void {
  try {
    window.localStorage.removeItem(BUDGET_INPUTS_KEY);
    window.localStorage.removeItem(OLD_KEY);
  } catch {
    // 무시
  }
}

// 앱이 뜰 때 한 번 등록: 로그아웃 상태가 확인되면 지운다
if (typeof window !== "undefined") whenLoggedOut(clearBudgetInputs);
