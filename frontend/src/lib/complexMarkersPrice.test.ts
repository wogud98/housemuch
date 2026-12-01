import { describe, expect, it } from "vitest";

import { formatKrw, perPyeong } from "@/lib/colors";
import { markerPrice } from "@/lib/complexMarkers";

// 사용자 피드백 2026-12-01: 지도 알약이 평당가로만 보임 → 범례의 거래가·평당가 선택을 따름
describe("markerPrice", () => {
  const m = { median_per_m2: 10_000_000, median_price_krw: 850_000_000 };

  it("거래가면 거래가 중위값", () => {
    expect(markerPrice(m, "median_price_krw")).toBe(formatKrw(850_000_000));
  });

  it("평당가면 ㎡당 중위가 × 3.3058", () => {
    expect(markerPrice(m, "median_per_m2")).toBe(formatKrw(perPyeong(10_000_000)));
  });

  it("값이 없으면 null(알약에 이름만)", () => {
    expect(markerPrice({ median_per_m2: null }, "median_price_krw")).toBeNull();
    expect(markerPrice({ median_per_m2: null, median_price_krw: null }, "median_per_m2")).toBeNull();
  });
});
