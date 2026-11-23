import { describe, expect, it } from "vitest";

import { quantileBreaks, viewBreaks } from "./colors";

describe("quantileBreaks (서버 color_scale.py와 같은 규칙)", () => {
  // 기대값은 파이썬 statistics.quantiles(n=7, method="inclusive") + round로 만들었다(2026-11-19)
  it.each([
    [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [2, 4, 5, 6, 7, 9]],
    [[5, 5, 5, 5, 5, 5, 5, 9], [5]],
    [[100, 200, 300, 400, 500, 600, 700], [186, 271, 357, 443, 529, 614]],
    [[3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7, 9, 3, 2, 3, 8, 4], [2, 3, 4, 5, 7, 8]],
  ])("%j → %j", (values, expected) => {
    expect(quantileBreaks(values)).toEqual(expected);
  });

  it("값이 단계 수보다 적거나 모두 같으면 나누지 않는다", () => {
    expect(quantileBreaks([1, 2, 3])).toEqual([]);
    expect(quantileBreaks(Array(10).fill(7))).toEqual([]);
  });
});

describe("viewBreaks (보이는 지역 기준)", () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ code: `c${i}`, value: (i + 1) * 100 }));
  const nation = [150, 250, 350, 450, 550, 650];

  it("화면 안 지역의 값만으로 나눈다", () => {
    const visible = new Set(["c0", "c1", "c2", "c3", "c4", "c5", "c6"]); // 100~700
    expect(viewBreaks(items, visible, nation)).toEqual({ breaks: [186, 271, 357, 443, 529, 614], scope: "view" });
  });

  it("값 없는 지역은 빼고, 나눌 수 없으면 전국 기준으로 돌아간다", () => {
    const withNull = [...items, { code: "x", value: null }];
    expect(viewBreaks(withNull, new Set(["c0", "c1", "x"]), nation)).toEqual({ breaks: nation, scope: "nation" });
  });
});
