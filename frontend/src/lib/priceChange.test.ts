import { describe, expect, it } from "vitest";

import { priceChange } from "./priceChange";

describe("앞 거래 대비 오르내림", () => {
  it("앞 거래가 없으면 표시하지 않는다", () => {
    expect(priceChange(100, null)).toBeNull();
    expect(priceChange(100, undefined)).toBeNull();
  });

  it("크기에 따라 단계", () => {
    expect(priceChange(5_000_000_000, 4_450_000_000)).toEqual({ dir: "up", pct: 12.4, tier: "big" });
    expect(priceChange(690_000_000, 565_000_000)?.tier).toBe("big");
    expect(priceChange(103, 100)).toEqual({ dir: "up", pct: 3, tier: "mid" });
    expect(priceChange(98, 100)).toEqual({ dir: "down", pct: 2, tier: "small" });
    expect(priceChange(100, 100)).toEqual({ dir: "flat", pct: 0, tier: "flat" });
  });
});
