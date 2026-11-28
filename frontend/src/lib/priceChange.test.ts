import { describe, expect, it } from "vitest";

import { changeTone, gapLabel, latestInUnit, priceChange } from "./priceChange";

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

describe("같은 조건 묶음의 가장 최근 거래", () => {
  it("면적·층이 같은 거래 중 날짜가 가장 늦은 것만", () => {
    const a = { deal_date: "2026-06-02", area_m2: 84.8, floor: 13, complex_name: "더샵" };
    const b = { deal_date: "2025-07-04", area_m2: 84.8, floor: 13, complex_name: "더샵" };
    const c = { deal_date: "2026-10-19", area_m2: 84.8, floor: 16, complex_name: "더샵" };
    const latest = latestInUnit([b, a, c]);
    expect(latest.has(a) && latest.has(c) && !latest.has(b)).toBe(true);
  });
});

describe("앞 거래와의 기간", () => {
  it("년·개월로", () => {
    expect(gapLabel("2025-03-14", "2026-05-20")).toBe("1년 2개월");
    expect(gapLabel("2025-03-14", "2025-08-01")).toBe("4개월");
    expect(gapLabel("2025-03-14", "2025-03-30")).toBe("1개월 안");
    expect(gapLabel("2024-11-26", "2026-11-26")).toBe("2년");
  });
});

describe("오르내림 색", () => {
  it("평소엔 오름 빨강·내림 파랑", () => {
    expect(changeTone("up", false).arrow).toBe("#ff3b30");
    expect(changeTone("down", false).text).toBe("#0050a8");
  });

  it("색 구분 돕기: 오름 주황(#d55e00)·내림 파랑(#0072b2), 글자·바탕도 같은 색 계열", () => {
    expect(changeTone("up", true)).toEqual({ arrow: "#d55e00", text: "#a14400", bg: "rgba(213,94,0,0.14)" });
    expect(changeTone("down", true)).toEqual({ arrow: "#0072b2", text: "#00527f", bg: "rgba(0,114,178,0.13)" });
  });
});
