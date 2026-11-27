import { describe, expect, it } from "vitest";

import { oddsText } from "./wardrobeOdds";

describe("상자 확률 한 줄", () => {
  it("등급 순서대로, 소수 한 자리까지", () => {
    expect(oddsText({ stray: 0.4, house: 0.3, divine: 0.1, miss: 0.2 })).toBe("길냥이 40% · 집냥이 30% · 묘신 10% · 꽝 20%");
    expect(oddsText({ stray: 0.5, house: 0.375, divine: 0.125 })).toBe("길냥이 50% · 집냥이 37.5% · 묘신 12.5%");
    expect(oddsText({ house: 0.6, divine: 0.2, miss: 0.2 })).toBe("집냥이 60% · 묘신 20% · 꽝 20%");
  });
});
