import { describe, expect, it } from "vitest";

import { easeInOutCubic, easeOutCubic } from "./motion";

describe("easeInOutCubic (지도 이동 곡선)", () => {
  it("양 끝과 가운데", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it("처음엔 천천히(가속), 끝엔 천천히(감속), 범위 밖은 잘라냄", () => {
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
    expect(easeInOutCubic(0.9)).toBeGreaterThan(0.9);
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
  });

  it("되돌아가지 않는다(단조 증가)", () => {
    let prev = 0;
    for (let i = 1; i <= 100; i++) {
      const v = easeInOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});

describe("easeOutCubic (손을 뗀 뒤 미끄러짐)", () => {
  it("빠르게 출발해 끝에서 천천히", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.2)).toBeGreaterThan(0.4); // 처음 20%에 40% 넘게 이동
    expect(1 - easeOutCubic(0.9)).toBeLessThan(0.01); // 마지막 10%는 거의 멈춤
  });
});
