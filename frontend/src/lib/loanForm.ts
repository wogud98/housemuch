/** 상담 입력 칸(빠진 값·고치기) 계산(순수 함수). 금액 칸은 "만 원" 단위 숫자로 받는다. */
import type { LoanKey, LoanValues, UnderstoodValue } from "./api";

export const FIELD_LABEL: Record<LoanKey, string> = {
  region_name: "지역",
  savings: "모은 돈",
  annual_income: "연소득",
  first_home: "생애최초",
};

/** 금액 칸의 글 → 원. "15,000" → 150,000,000. 비었거나 숫자가 아니면 null */
export function manwonToWon(text: string): number | null {
  const t = text.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Math.round(Number(t) * 10_000);
}

/** 원 → 읽기 쉬운 금액("1억 5,000만원"). 서버 표기(domain/money_render.won)와 같다 */
export function formatWon(won: number): string {
  const man = Math.floor(won / 10_000);
  const eok = Math.floor(man / 10_000);
  const rest = man % 10_000;
  if (eok === 0) return `${rest.toLocaleString("ko-KR")}만원`;
  return rest === 0 ? `${eok}억원` : `${eok}억 ${rest.toLocaleString("ko-KR")}만원`;
}

export interface FormState {
  region_name: string;
  savings: string; // 만 원
  annual_income: string; // 만 원
  first_home: boolean | null;
}

/** 받은 값 → 입력 칸의 처음 값 */
export function initialForm(understood: UnderstoodValue[] = []): FormState {
  const v = Object.fromEntries(understood.map((u) => [u.key, u.value]));
  const man = (x: unknown) => (typeof x === "number" ? String(Math.round(x / 10_000)) : "");
  return {
    region_name: typeof v.region_name === "string" ? v.region_name : "",
    savings: man(v.savings),
    annual_income: man(v.annual_income),
    first_home: typeof v.first_home === "boolean" ? v.first_home : null,
  };
}

/** 입력 칸 → 보낼 값과 대화창에 남길 글. 보여 준 칸(keys)이 다 차야 보낼 수 있다(아니면 null) */
export function buildValues(form: FormState, keys: LoanKey[]): { values: LoanValues; text: string } | null {
  const values: LoanValues = {};
  const parts: string[] = [];
  for (const k of keys) {
    if (k === "region_name") {
      const r = form.region_name.trim();
      if (!r) return null;
      values.region_name = r;
      parts.push(`지역 ${r}`);
    } else if (k === "first_home") {
      if (form.first_home === null) return null;
      values.first_home = form.first_home;
      parts.push(`생애최초 ${form.first_home ? "네" : "아니요"}`);
    } else {
      const won = manwonToWon(form[k]);
      if (won === null) return null;
      values[k] = won;
      parts.push(`${FIELD_LABEL[k]} ${formatWon(won)}`);
    }
  }
  return { values, text: `${parts.join(", ")}(으)로 계산해 줘` };
}
