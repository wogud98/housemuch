import { describe, expect, it } from "vitest";

import { hexToRgb, stripePattern } from "./pattern";

describe("stripePattern", () => {
  it("크기에 맞는 RGBA 배열이고, 일부 픽셀만 칠한다", () => {
    const p = stripePattern("#8c9692", 8);
    expect(p.data.length).toBe(8 * 8 * 4);
    const alphas = Array.from({ length: 64 }, (_, i) => p.data[i * 4 + 3]);
    const on = alphas.filter((a) => a > 0).length;
    expect(on).toBeGreaterThan(0);
    expect(on).toBeLessThan(64);
  });

  it("타일처럼 이어 붙여도 빗금이 끊기지 않는다(왼쪽 끝과 오른쪽 끝이 이어짐)", () => {
    const p = stripePattern("#000000", 8);
    const at = (x: number, y: number) => p.data[(y * 8 + x) * 4 + 3] > 0;
    // (7, 0)이 칠해져 있으면 다음 타일의 (0, 0)과 이어진다
    expect(at(7, 0) || at(0, 7)).toBe(true);
  });
});

describe("hexToRgb", () => {
  it("16진수 색을 RGB로", () => {
    expect(hexToRgb("#8c9692")).toEqual([140, 150, 146]);
  });
});
