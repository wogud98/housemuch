import { describe, expect, it } from "vitest";

import { clampCursorScale, scaledCursorValue } from "./cursorScale";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 32 32"><rect/></svg>';

describe("커서 크기", () => {
  it("기본 24px 기준으로 크기와 클릭 점(32 격자 좌표)을 같은 비율로", () => {
    const v = scaledCursorValue(SVG, 2, [16, 16], "grab");
    expect(decodeURIComponent(v)).toContain('width="48" height="48"');
    expect(v.endsWith(") 24 24, grab")).toBe(true);
  });
  it("범위를 넘으면 0.75~2.5배(18~60px)로 자른다", () => {
    expect(clampCursorScale(5)).toBe(2.5);
    expect(clampCursorScale(0.1)).toBe(0.75);
    expect(clampCursorScale(Number.NaN)).toBe(1);
    expect(decodeURIComponent(scaledCursorValue(SVG, 9, [5, 3], "auto"))).toContain('width="60"');
  });
});
