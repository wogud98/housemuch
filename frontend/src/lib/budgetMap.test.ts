import { describe, expect, it } from "vitest";

import {
  AFFORDABLE_COLOR,
  areaClassOf,
  buildAffordableExpression,
  OVER_BUDGET_COLOR,
  representativePrice,
} from "./budgetMap";

const regulated = [{ prefix: "11" }, { prefix: "41290" }];
const extra = { n: 10, period_months: 3, high_dispersion: false };

describe("살 수 있는 곳 지도 색칠", () => {
  it("동네를 규제지역·수도권·지방으로 나눈다", () => {
    expect(areaClassOf("1117010100", regulated)).toBe("regulated");
    expect(areaClassOf("4129010100", regulated)).toBe("regulated");
    expect(areaClassOf("4111310100", regulated)).toBe("capital");
    expect(areaClassOf("2611010100", regulated)).toBe("local");
  });

  it("대표 집값: ㎡당이면 면적을 곱하고, 거래가면 그대로", () => {
    expect(representativePrice(10_000_000, "median_per_m2", 84)).toBe(840_000_000);
    expect(representativePrice(500_000_000, "median_price_krw", 84)).toBe(500_000_000);
  });

  it("같은 집값이라도 구분별 최대 집값으로 판정", () => {
    const stats = {
      metric: "median_per_m2" as const,
      items: [
        { code: "1117010100", value: 5_000_000, ...extra }, // 서울 84㎡ 4.2억
        { code: "2611010100", value: 5_000_000, ...extra }, // 부산 84㎡ 4.2억
        { code: "4111310100", value: null, ...extra }, // 시세 없음: 칠하지 않고 수에서도 뺀다
      ],
    };
    const r = buildAffordableExpression(stats, regulated, {
      areaM2: 84,
      maxByClass: { regulated: 250_000_000, capital: 400_000_000, local: 500_000_000 },
    });
    expect(r.expression.slice(2)).toEqual(["1117010100", OVER_BUDGET_COLOR, "2611010100", AFFORDABLE_COLOR, "rgba(0,0,0,0)"]);
    expect([r.inside, r.total]).toEqual([1, 2]);
  });
});
