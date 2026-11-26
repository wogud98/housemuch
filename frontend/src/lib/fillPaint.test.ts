import { describe, expect, it } from "vitest";

import { NO_DATA_COLOR } from "./colors";
import { fillFor } from "./fillPaint";

describe("지역 색칠 고르기", () => {
  const price = { dong: "시세색", sigungu: "시세색-구" };
  const budget = { dong: "초록" };

  it("살 수 있는 곳에서는 시세 색을 쓰지 않는다(예산 색이 없으면 빈 색)", () => {
    expect(fillFor("budget", "dong", price, budget)).toBe("초록");
    expect(fillFor("budget", "sigungu", price, budget)).toBe(NO_DATA_COLOR); // 신고된 버그: 여기서 시세 색이 보였다
  });

  it("시세에서는 예산 색을 쓰지 않는다", () => {
    expect(fillFor("price", "dong", price, budget)).toBe("시세색");
    expect(fillFor("price", "sido", price, budget)).toBe(NO_DATA_COLOR);
  });
});
