import { describe, expect, it } from "vitest";

import { areaClassOf, buildShareExpression, OVER_BUDGET_COLOR, overBudgetFill, SHARE_STEPS, shareColor } from "./budgetMap";
import { budgetSteps, budgetThemeHint, DEFAULT_BUDGET_THEME } from "./mapTheme";

const G = budgetSteps(DEFAULT_BUDGET_THEME); // 기본(초록) 4단계

const regulated = [{ prefix: "11" }, { prefix: "41290" }];

describe("살 수 있는 곳 히트맵", () => {
  it("동네를 규제지역·수도권·지방으로 나눈다(대출 계산 대표 지역 고르기)", () => {
    expect(areaClassOf("1117010100", regulated)).toBe("regulated");
    expect(areaClassOf("4129010100", regulated)).toBe("regulated");
    expect(areaClassOf("4111310100", regulated)).toBe("capital");
    expect(areaClassOf("2611010100", regulated)).toBe("local");
  });

  it("기본 테마(초록)는 예전부터 쓰던 4색 그대로, 단계 수와 색 수가 같다", () => {
    expect(G).toEqual(["#c4e8d1", "#86cfa2", "#3fae6f", "#1d8a52"]);
    expect(G).toHaveLength(SHARE_STEPS.length);
  });

  it("비율 단계: 0%는 회색, 조금이라도 있으면 가장 연한 색, 많을수록 진하게", () => {
    expect(shareColor(0, G)).toBe(OVER_BUDGET_COLOR);
    expect(shareColor(0.03, G)).toBe(G[0]);
    expect(shareColor(0.25, G)).toBe(G[1]);
    expect(shareColor(0.6, G)).toBe(G[2]);
    expect(shareColor(1, G)).toBe(G[3]);
    expect(shareColor(null, G)).toBe("rgba(0,0,0,0)");
  });

  it("다른 테마를 고르면 그 테마의 색으로 칠한다(살 수 있는 곳 테마, 2026-11-27)", () => {
    const cobalt = budgetSteps({ ...DEFAULT_BUDGET_THEME, preset: "cobalt" });
    expect(cobalt).not.toEqual(G);
    expect(shareColor(1, cobalt)).toBe(cobalt[3]);
  });

  it("회색에 가까운 테마는 '예산 안 거래 없음(회색)'과 헷갈린다고 알린다", () => {
    expect(budgetThemeHint(DEFAULT_BUDGET_THEME)).toBeNull();
    expect(budgetThemeHint({ ...DEFAULT_BUDGET_THEME, saturation: 0 })).not.toBeNull();
    expect(budgetThemeHint({ ...DEFAULT_BUDGET_THEME, preset: "custom", low: "#eeeeee", high: "#333333" })).not.toBeNull();
  });

  it("거래가 적은 지역(share null)은 칠하지 않고 수에서도 뺀다", () => {
    const r = buildShareExpression(
      {
        items: [
          { code: "4131000000", n: 100, inside: 38, share: 0.38 },
          { code: "1117000000", n: 50, inside: 0, share: 0 },
          { code: "4136000000", n: 2, inside: 1, share: null },
        ],
      },
      G,
    );
    expect(r.expression.slice(2)).toEqual(["4131000000", G[1], "1117000000", OVER_BUDGET_COLOR, "rgba(0,0,0,0)"]);
    expect([r.inside, r.total]).toEqual([1, 2]);
    expect(r.overCodes).toEqual(["1117000000"]); // 색 구분 돕기 점무늬가 덮을 곳
  });

  it("색 구분 돕기: '없음'은 아주 옅은 바탕 + 회색 점무늬(지도·범례 같은 값), 끄면 회색", () => {
    expect(overBudgetFill(false)).toEqual({ color: OVER_BUDGET_COLOR });
    expect(overBudgetFill(true)).toEqual({ color: "#f4f4f6", pattern: { kind: "dots", ink: "#6e6e73", alpha: 1 } });
    const r = buildShareExpression({ items: [{ code: "1117000000", n: 50, inside: 0, share: 0 }] }, G, true);
    expect(r.expression.slice(2)).toEqual(["1117000000", "#f4f4f6", "rgba(0,0,0,0)"]);
    expect(shareColor(0.6, G, "#f4f4f6")).toBe(G[2]); // 다른 단계 색은 그대로
  });
});
