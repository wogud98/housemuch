import { describe, expect, it } from "vitest";

import { SEA_BASE, seaPattern } from "./seaTexture";

describe("seaPattern (바다 물결무늬)", () => {
  const p = seaPattern(64, 10, 7);

  it("크기에 맞는 불투명 이미지", () => {
    expect([p.width, p.height, p.data.length]).toEqual([64, 64, 64 * 64 * 4]);
    for (let i = 3; i < p.data.length; i += 4) expect(p.data[i]).toBe(255);
  });

  it("같은 시드면 같은 무늬", () => {
    expect(seaPattern(64, 10, 7).data).toEqual(p.data);
    expect(seaPattern(64, 10, 8).data).not.toEqual(p.data);
  });

  it("바탕은 깊은 청록, 빛줄기는 그보다 밝다", () => {
    const g = (i: number) => p.data[i * 4 + 1];
    const greens = Array.from({ length: 64 * 64 }, (_, i) => g(i));
    expect(Math.min(...greens)).toBeLessThanOrEqual(SEA_BASE[1]);
    expect(Math.max(...greens)).toBeGreaterThan(SEA_BASE[1] + 30);
  });

  it("가장자리가 이어진다(왼쪽 끝 열과 오른쪽 끝 열이 비슷)", () => {
    let diff = 0;
    for (let y = 0; y < 64; y++) diff += Math.abs(p.data[(y * 64) * 4 + 1] - p.data[(y * 64 + 63) * 4 + 1]);
    expect(diff / 64).toBeLessThan(25);
  });
});
