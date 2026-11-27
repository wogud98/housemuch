import { describe, expect, it } from "vitest";

import { DEFAULT_BUDGET_INPUTS, parseBudgetInputs } from "./budgetInputs";

describe("살 수 있는 곳 입력값 보관", () => {
  it("저장된 값을 되살린다(연동 여부·조건 포함)", () => {
    const v = {
      ...DEFAULT_BUDGET_INPUTS,
      linked: true,
      answers: { ...DEFAULT_BUDGET_INPUTS.answers, savings: "20000", first: "yes" as const, newlywed: true },
      years: 40 as const,
      minArea: 59 as const,
    };
    expect(parseBudgetInputs(JSON.stringify(v))).toEqual(v);
  });
  it("없거나 깨졌거나 이상한 값이면 기본값으로(기본은 연동 안 함)", () => {
    expect(parseBudgetInputs(null)).toEqual(DEFAULT_BUDGET_INPUTS);
    expect(DEFAULT_BUDGET_INPUTS.linked).toBe(false);
    expect(parseBudgetInputs("{oops")).toEqual(DEFAULT_BUDGET_INPUTS);
    const bad = parseBudgetInputs(JSON.stringify({ answers: { savings: "<script>" }, years: 99 }));
    expect(bad.answers.savings).toBe(DEFAULT_BUDGET_INPUTS.answers.savings);
    expect(bad.years).toBe(30);
  });
  it("예전 형식(생애최초 켜기만 있던 v1)을 옮겨 읽는다", () => {
    const old = JSON.stringify({ savings: "20000", income: "8000", other: "0", buyer: "first_home", years: 40 });
    const v = parseBudgetInputs(null, old);
    expect(v.answers).toMatchObject({ savings: "20000", income: "8000", first: "yes" });
    expect(v.years).toBe(40);
  });
});
