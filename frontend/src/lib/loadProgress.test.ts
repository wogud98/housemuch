import { describe, expect, it } from "vitest";

import { nextProgress } from "./loadProgress";

describe("첫 로딩 진행률", () => {
  it("목표까지는 빠르게, 그 뒤엔 한도까지 천천히, 한도를 넘지 않는다", () => {
    const t = { progress: 22, creep: 50 };
    let v = 0;
    for (let i = 0; i < 20; i++) v = nextProgress(v, t);
    expect(v).toBeGreaterThanOrEqual(22);
    const before = v;
    v = nextProgress(v, t);
    expect(v).toBeGreaterThan(before); // 멈춰 보이지 않게 계속 조금씩
    for (let i = 0; i < 2000; i++) v = nextProgress(v, t);
    expect(v).toBeLessThanOrEqual(50);
  });

  it("완료(100)면 100까지", () => {
    let v = 80;
    for (let i = 0; i < 40; i++) v = nextProgress(v, { progress: 100, creep: 100 });
    expect(v).toBe(100);
  });
});
