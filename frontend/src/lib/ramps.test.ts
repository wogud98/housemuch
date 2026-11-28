import { describe, expect, it } from "vitest";

import { BUDGET_RAMP_KEYS, buildFillColorExpression, colorFor, DEFAULT_RAMP, PRICE_RAMP, PRICE_RAMP_KEYS, RAMP_KEYS, RAMPS } from "./colors";

const luminance = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const l = c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
};

describe("시세 색 체계", () => {
  it("테마 창 순서는 기본 색 체계가 맨 앞(시세: 그라파이트, 살 수 있는 곳: 초록), 살 수 있는 곳엔 회색 계열 없음", () => {
    expect(PRICE_RAMP_KEYS[0]).toBe(DEFAULT_RAMP);
    expect(BUDGET_RAMP_KEYS[0]).toBe("green");
    expect(BUDGET_RAMP_KEYS).not.toContain("graphite");
    for (const k of [...PRICE_RAMP_KEYS, ...BUDGET_RAMP_KEYS]) expect(RAMP_KEYS).toContain(k);
  });

  it.each(RAMP_KEYS)("%s: 7단계, 옅은 것부터 진한 것까지 밝기가 차례로 낮아진다", (key) => {
    const ramp = RAMPS[key];
    expect(ramp).toHaveLength(7);
    const lum = ramp.map(luminance);
    for (let i = 1; i < lum.length; i++) expect(lum[i]).toBeLessThan(lum[i - 1]);
  });

  // 예전엔 "색각 친화"(cvd) 한 가지만 이 기준을 봤다. 그 색 체계는 색 구분 돕기로 옮겼고(2026-11-27),
  // 남은 시세 색 체계가 모두 이 기준을 넘어서 색 구분 돕기에서도 시세 색은 그대로 쓴다
  it.each(PRICE_RAMP_KEYS)("%s: 이웃 단계 밝기 차이가 커서 색을 못 가려도 단계가 읽힌다", (key) => {
    const lum = RAMPS[key].map(luminance);
    for (let i = 1; i < lum.length; i++) expect(lum[i - 1] / lum[i]).toBeGreaterThan(1.15);
  });

  it("'색각 친화' 색 체계는 목록에 없다(색 구분 돕기로 옮김)", () => {
    expect(RAMP_KEYS).not.toContain("cvd");
    expect(PRICE_RAMP_KEYS).toEqual(["graphite", "amber", "cobalt"]);
  });

  it("기본값과 고른 색 체계로 칠한다", () => {
    expect(PRICE_RAMP).toEqual(RAMPS[DEFAULT_RAMP]);
    expect(colorFor(999, [10, 20, 30, 40, 50, 60], RAMPS.cobalt)).toBe(RAMPS.cobalt[6]);
    expect(buildFillColorExpression([{ code: "a", value: 1 }], [10], RAMPS.amber)).toEqual([
      "match",
      ["get", "code"],
      "a",
      RAMPS.amber[0],
      "rgba(0,0,0,0)",
    ]);
  });
});
