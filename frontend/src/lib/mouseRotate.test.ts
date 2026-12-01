import { describe, expect, it } from "vitest";

import { isRotateDrag, rotateStep } from "@/lib/mouseRotate";

// 사용자 피드백 2026-12-01: 오른쪽 버튼 끌기 회전이 너무 빠르고 기울기는 거의 안 바뀜
describe("rotateStep", () => {
  it("가로 100px이면 25°만 돈다(MapLibre 기본은 80°)", () => {
    expect(rotateStep(100, 0)).toEqual({ bearing: 25, pitch: -0 });
  });

  it("위로 끌면 더 기울어지고 아래로 끌면 덜 기울어진다", () => {
    expect(rotateStep(0, -50).pitch).toBe(20);
    expect(rotateStep(0, 50).pitch).toBe(-20);
  });
});

describe("isRotateDrag", () => {
  it("오른쪽 버튼, 또는 Ctrl을 누른 왼쪽 버튼", () => {
    expect(isRotateDrag({ button: 2, ctrlKey: false })).toBe(true);
    expect(isRotateDrag({ button: 0, ctrlKey: true })).toBe(true);
    expect(isRotateDrag({ button: 0, ctrlKey: false })).toBe(false);
  });
});
