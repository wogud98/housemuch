import { describe, expect, it } from "vitest";

import { type Store, storeWith } from "./useLevelData";

const empty: Store<number> = { order: [], data: {}, error: {} };

describe("단계 데이터 기억(storeWith)", () => {
  it("같은 조건의 단계들을 모은다", () => {
    const s = storeWith(storeWith(empty, "apartment", "sido", 1), "apartment", "dong", 3);
    expect(s.data.apartment).toEqual({ sido: 1, dong: 3 });
  });

  it("받으면 그 조건의 오류는 지운다", () => {
    const s = storeWith({ ...empty, error: { apartment: "실패" } }, "apartment", "sido", 1);
    expect(s.error.apartment).toBeUndefined();
  });

  it("기억할 조건 수를 넘으면 가장 오래 안 쓴 조건부터 버린다", () => {
    let s = storeWith(empty, "a", "sido", 1, 2);
    s = storeWith(s, "b", "sido", 2, 2);
    s = storeWith(s, "a", "dong", 3, 2); // a를 다시 씀 → b가 가장 오래됨
    s = storeWith(s, "c", "sido", 4, 2);
    expect(Object.keys(s.data).sort()).toEqual(["a", "c"]);
    expect(s.order).toEqual(["c", "a"]);
  });
});
