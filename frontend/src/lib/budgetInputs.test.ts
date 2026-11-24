import { describe, expect, it } from "vitest";

import { DEFAULT_BUDGET_INPUTS, parseBudgetInputs } from "./budgetInputs";

describe("살 수 있는 곳 입력값 보관", () => {
  it("저장된 값을 되살린다", () => {
    const v = { ...DEFAULT_BUDGET_INPUTS, savings: "20000", buyer: "first_home", years: 40, minArea: 59 };
    expect(parseBudgetInputs(JSON.stringify(v))).toEqual(v);
  });
  it("없거나 깨졌거나 이상한 값이면 기본값으로", () => {
    expect(parseBudgetInputs(null)).toEqual(DEFAULT_BUDGET_INPUTS);
    expect(parseBudgetInputs("{oops")).toEqual(DEFAULT_BUDGET_INPUTS);
    expect(parseBudgetInputs(JSON.stringify({ savings: "<script>", buyer: "x", years: 99 }))).toEqual(DEFAULT_BUDGET_INPUTS);
  });
});
