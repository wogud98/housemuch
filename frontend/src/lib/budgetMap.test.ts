import { describe, expect, it } from "vitest";

import { areaClassOf, buildShareExpression, OVER_BUDGET_COLOR, SHARE_STEPS, shareColor } from "./budgetMap";

const regulated = [{ prefix: "11" }, { prefix: "41290" }];

describe("살 수 있는 곳 히트맵", () => {
  it("동네를 규제지역·수도권·지방으로 나눈다(대출 계산 대표 지역 고르기)", () => {
    expect(areaClassOf("1117010100", regulated)).toBe("regulated");
    expect(areaClassOf("4129010100", regulated)).toBe("regulated");
    expect(areaClassOf("4111310100", regulated)).toBe("capital");
    expect(areaClassOf("2611010100", regulated)).toBe("local");
  });

  it("비율 단계: 0%는 회색, 조금이라도 있으면 가장 연한 초록, 많을수록 진하게", () => {
    expect(shareColor(0)).toBe(OVER_BUDGET_COLOR);
    expect(shareColor(0.03)).toBe(SHARE_STEPS[0].color);
    expect(shareColor(0.25)).toBe(SHARE_STEPS[1].color);
    expect(shareColor(0.6)).toBe(SHARE_STEPS[2].color);
    expect(shareColor(1)).toBe(SHARE_STEPS[3].color);
    expect(shareColor(null)).toBe("rgba(0,0,0,0)");
  });

  it("거래가 적은 지역(share null)은 칠하지 않고 수에서도 뺀다", () => {
    const r = buildShareExpression({
      items: [
        { code: "4131000000", n: 100, inside: 38, share: 0.38 },
        { code: "1117000000", n: 50, inside: 0, share: 0 },
        { code: "4136000000", n: 2, inside: 1, share: null },
      ],
    });
    expect(r.expression.slice(2)).toEqual(["4131000000", SHARE_STEPS[1].color, "1117000000", OVER_BUDGET_COLOR, "rgba(0,0,0,0)"]);
    expect([r.inside, r.total]).toEqual([1, 2]);
  });
});
