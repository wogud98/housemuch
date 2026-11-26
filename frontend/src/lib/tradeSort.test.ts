import { describe, expect, it } from "vitest";

import { sortTrades } from "./tradeSort";

const rows = [
  { deal_date: "2026-11-16", price_krw: 45 },
  { deal_date: "2026-11-11", price_krw: 25 },
  { deal_date: "2026-10-30", price_krw: 41 },
  { deal_date: "2026-10-30", price_krw: 25 },
];

describe("거래 정렬", () => {
  it("날짜 내림차순·오름차순", () => {
    expect(sortTrades(rows, "date", "desc").map((r) => r.deal_date)).toEqual(["2026-11-16", "2026-11-11", "2026-10-30", "2026-10-30"]);
    expect(sortTrades(rows, "date", "asc")[0].deal_date).toBe("2026-10-30");
  });

  it("가격 순, 같은 가격이면 원래 순서", () => {
    expect(sortTrades(rows, "price", "desc").map((r) => r.price_krw)).toEqual([45, 41, 25, 25]);
    const asc = sortTrades(rows, "price", "asc");
    expect(asc.map((r) => r.price_krw)).toEqual([25, 25, 41, 45]);
    expect(asc[0].deal_date).toBe("2026-11-11"); // 같은 25면 원래(최신) 순서
  });

  it("원본은 바꾸지 않는다", () => {
    sortTrades(rows, "price", "asc");
    expect(rows[0].price_krw).toBe(45);
  });
});

describe("정렬 선택 기억", () => {
  it("저장값을 읽고, 깨졌으면 최신순", async () => {
    const { parseSortPref } = await import("./tradeSort");
    expect(parseSortPref('{"key":"price","dir":"asc"}')).toEqual({ key: "price", dir: "asc" });
    expect(parseSortPref("깨짐")).toEqual({ key: "date", dir: "desc" });
    expect(parseSortPref('{"key":"area","dir":"asc"}')).toEqual({ key: "date", dir: "desc" });
    expect(parseSortPref(null)).toEqual({ key: "date", dir: "desc" });
  });
});

describe("면적 거르기", () => {
  it("반올림한 ㎡가 같은 거래만, null이면 전체", async () => {
    const { filterByArea } = await import("./tradeSort");
    const rows = [{ area_m2: 84.98 }, { area_m2: 84.79 }, { area_m2: 59.81 }, { area_m2: null }];
    expect(filterByArea(rows, 85)).toHaveLength(2);
    expect(filterByArea(rows, 60)).toEqual([{ area_m2: 59.81 }]);
    expect(filterByArea(rows, null)).toHaveLength(4);
  });
});

describe("면적·층 함께 거르기", () => {
  it("둘 다 걸면 둘 다 맞는 거래만", async () => {
    const { filterTrades } = await import("./tradeSort");
    const rows = [
      { area_m2: 84.8, floor: 13 },
      { area_m2: 84.8, floor: 16 },
      { area_m2: 59.9, floor: 13 },
    ];
    expect(filterTrades(rows, { area: 85, floor: null })).toHaveLength(2);
    expect(filterTrades(rows, { area: null, floor: 13 })).toHaveLength(2);
    expect(filterTrades(rows, { area: 85, floor: 13 })).toEqual([{ area_m2: 84.8, floor: 13 }]);
  });
});
