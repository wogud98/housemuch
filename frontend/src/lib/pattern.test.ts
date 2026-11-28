import { describe, expect, it } from "vitest";

import { fillImage, fillImageId, hexToRgb, PATTERN_TILES, patternImage, patternImageId, patternSvg, stripePattern, swatchStyle } from "./pattern";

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

describe("색 구분 돕기 무늬", () => {
  const dots = { kind: "dots", ink: "#6e6e73", alpha: 1 } as const;
  const alphaAt = (img: { width: number; data: Uint8Array }, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
  const coverage = (img: { width: number; data: Uint8Array }) =>
    img.data.reduce((a, v, i) => (i % 4 === 3 ? a + v : a), 0) / (img.width * img.width * 255);

  it("화소 비율만큼 촘촘히 그리고, 칸 폭은 정수 화소·실제 비율을 함께 돌려준다", () => {
    const one = patternImage(dots, 1);
    expect([one.width, one.height, one.pixelRatio]).toEqual([6, 6, 1]);
    const two = patternImage(dots, 2);
    expect([two.width, two.pixelRatio]).toEqual([12, 2]);
    expect(two.data.length).toBe(12 * 12 * 4);
    // 1.25배 화면: 6 × 1.25 = 7.5 → 8화소, 비율도 8/6으로 맞춘다(이어 붙인 자리가 어긋나지 않게)
    const odd = patternImage(dots, 1.25);
    expect(odd.width).toBe(8);
    expect(odd.pixelRatio).toBeCloseTo(8 / 6);
  });

  it("바탕은 투명, 무늬 자리만 무늬 색으로 칠한다", () => {
    const img = patternImage(dots, 2);
    expect(alphaAt(img, 3, 3)).toBe(255); // 점 (1.5, 1.5) 가운데
    expect(alphaAt(img, 9, 3)).toBe(0); // 점 사이
    const i = (3 * 12 + 3) * 4;
    expect(Array.from(img.data.slice(i, i + 3))).toEqual([110, 110, 115]);
  });

  it("무늬 진하기(alpha)를 곱한다", () => {
    expect(alphaAt(patternImage({ ...dots, alpha: 0.5 }, 2), 3, 3)).toBe(128);
  });

  it.each(["hatch", "cross"] as const)("%s: 이어 붙여도 선이 끊기지 않는다(대각선이 모서리를 지난다)", (kind) => {
    const img = patternImage({ kind, ink: "#000000", alpha: 1 }, 2);
    const n = img.width;
    // "/" 대각선이 왼쪽 아래·오른쪽 위 모서리를 지나 옆 칸의 선과 이어진다
    expect(alphaAt(img, 0, n - 1)).toBeGreaterThan(0);
    expect(alphaAt(img, n - 1, 0)).toBeGreaterThan(0);
    // 칸 가운데 줄: 왼쪽 끝과 오른쪽 끝의 칠이 같다(맞닿는 자리에서 어긋나지 않음)
    const mid = Math.floor(n / 2);
    expect(alphaAt(img, 0, mid) > 0).toBe(alphaAt(img, n - 1, mid) > 0);
  });

  it("엇갈린 선은 두 방향 대각선이라 빗금보다 더 촘촘히 칠한다", () => {
    const cross = patternImage({ kind: "cross", ink: "#000000", alpha: 1 }, 2);
    expect(alphaAt(cross, 0, 0)).toBeGreaterThan(0); // "\" 대각선이 왼쪽 위 모서리를 지난다
    expect(coverage(cross)).toBeGreaterThan(coverage(patternImage({ kind: "hatch", ink: "#000000", alpha: 1 }, 2)));
  });

  it("바탕색 + 무늬 한 장: 불투명하고 무늬 자리는 무늬 색, 나머지는 바탕색(겹친 도형도 제 색·제 무늬)", () => {
    const img = fillImage({ color: "#e69f00", pattern: { kind: "dots", ink: "#000000", alpha: 0.5 } }, 2);
    expect(img.width).toBe(12);
    for (let i = 3; i < img.data.length; i += 4) expect(img.data[i]).toBe(255);
    const px = (x: number, y: number) => Array.from(img.data.slice((y * 12 + x) * 4, (y * 12 + x) * 4 + 3));
    expect(px(9, 3)).toEqual([230, 159, 0]); // 점 사이 = 바탕색
    expect(px(3, 3)).toEqual([115, 80, 0]); // 점 가운데 = 바탕색과 검정 반반
    // 무늬 없는 칠은 바탕색만 채운 작은 칸
    const solid = fillImage({ color: "#f0e442" }, 1);
    expect([solid.width, Array.from(solid.data.slice(0, 4))]).toEqual([4, [240, 228, 66, 255]]);
  });

  it("같은 무늬는 같은 이미지 이름(지도에 한 번만 등록)", () => {
    expect(fillImageId({ color: "#f0e442" })).toBe("hm-tile-f0e442");
    expect(fillImageId({ color: "#e69f00", pattern: { kind: "dots", ink: "#000000", alpha: 0.6 } })).toBe("hm-tile-e69f00-dots-000000-60");
    expect(patternImageId(dots)).toBe("hm-pat-dots-6e6e73-100");
    expect(patternImageId({ ...dots, alpha: 0.55 })).toBe("hm-pat-dots-6e6e73-55");
  });

  it("범례 칸 CSS: 바탕색 + 지도와 같은 모양의 SVG 무늬(같은 칸 크기)", () => {
    expect(swatchStyle({ color: "#f0e442" })).toEqual({ backgroundColor: "#f0e442" });
    const st = swatchStyle({ color: "#f4f4f6", pattern: dots });
    expect(st.backgroundColor).toBe("#f4f4f6");
    expect(st.backgroundSize).toBe("6px 6px");
    expect(st.backgroundImage).toMatch(/^url\("data:image\/svg\+xml,/);
    const svg = patternSvg(dots);
    expect(svg.match(/<circle/g)).toHaveLength(PATTERN_TILES.dots.shapes.length);
    expect(svg).toContain("fill='#6e6e73'");
    expect(patternSvg({ kind: "cross", ink: "#ffffff", alpha: 0.9 }).match(/<line/g)).toHaveLength(6);
  });
});
