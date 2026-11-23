import { describe, expect, it } from "vitest";

import type { LoanEstimate } from "./api";
import { explainLoan } from "./loanExplain";

const base: LoanEstimate = {
  max_price: 250_000_000,
  loan: 100_000_000,
  binding: "ltv",
  area: "regulated",
  area_name: "서울특별시 전역",
  ltv_rate: 0.4,
  loan_cap: 600_000_000,
  dsr_limit: 351_000_000,
  dsr_ratio: 0.4,
  stress_rate: 0.03,
  dsr_rate: 0.07,
  monthly_payment: 477_415,
  rate: 0.04,
  product: "variable",
  years: 30,
  rate_note: null,
  rules_version: "2026-11-23",
  as_of: "2026-11-23",
  notes: [],
  sources: [],
};

describe("explainLoan (왜 이 금액인가요)", () => {
  it("LTV에 걸리면: 모은 돈 ÷ (1 - LTV), 소득으로는 안 바뀐다는 안내", () => {
    const e = explainLoan(base, 150_000_000);
    expect(e.formula).toBe("1억 5,000만원 ÷ 60% = 2억 5,000만원 → 최대 대출 1억원");
    expect(e.bars.map((b) => [b.key, b.amount, b.binding])).toEqual([
      ["ltv", 100_000_000, true],
      ["cap", 600_000_000, false],
      ["dsr", 351_000_000, false],
    ]);
    expect(e.levers.join(" ")).toContain("소득·금리·만기를 바꿔도");
    expect(e.levers.join(" ")).toContain("생애최초");
  });

  it("DSR에 걸리면: 소득·만기·상품 안내, 지방은 총액 한도 막대 없음", () => {
    const e = explainLoan({ ...base, binding: "dsr", area: "local", loan_cap: null, ltv_rate: 0.7, dsr_rate: 0.0475 }, 100_000_000);
    expect(e.bars.map((b) => b.key)).toEqual(["ltv", "dsr"]);
    expect(e.headline).toContain("4.75%");
    expect(e.levers.some((l) => l.includes("40년"))).toBe(true);
  });

  it("총액 한도·대출 없음", () => {
    expect(explainLoan({ ...base, binding: "cap", loan_cap: 400_000_000 }, 1_500_000_000).headline).toContain("4억원");
    expect(explainLoan({ ...base, binding: "none", loan: 0 }, 100_000_000).formula).toBeNull();
  });
});
