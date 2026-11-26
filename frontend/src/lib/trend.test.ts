import { describe, expect, it } from "vitest";

import { linePath, fullMonth, labelEvery, labelIndices, monthLabel, niceTicks, periodChange, xPositions } from "./trend";

describe("niceTicks", () => {
  it("최소~최대를 덮는 깔끔한 눈금", () => {
    const t = niceTicks(12_830_000, 13_550_000, 3);
    expect(t[0]).toBeLessThanOrEqual(12_830_000);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(13_550_000);
    const steps = t.slice(1).map((v, i) => v - t[i]);
    expect(new Set(steps).size).toBe(1); // 간격이 일정하다
  });

  it("값이 하나뿐이어도 눈금이 생긴다", () => {
    expect(niceTicks(5_000_000, 5_000_000).length).toBeGreaterThanOrEqual(2);
  });
});

describe("linePath", () => {
  it("값이 없는 달에서 선을 끊는다", () => {
    const d = linePath(
      [
        { label: "6월", value: 10 },
        { label: "7월", value: null },
        { label: "8월", value: 20 },
      ],
      100,
      50,
      [10, 20],
    );
    expect(d).toBe("M0.0,50.0M100.0,0.0");
  });

  it("큰 값이 위(작은 y)로 간다", () => {
    const d = linePath(
      [
        { label: "a", value: 0 },
        { label: "b", value: 10 },
      ],
      10,
      10,
      [0, 10],
    );
    expect(d).toBe("M0.0,10.0L10.0,0.0");
  });
});

describe("xPositions / monthLabel", () => {
  it("점을 너비에 고르게 놓는다", () => {
    expect(xPositions(3, 100)).toEqual([0, 50, 100]);
    expect(xPositions(1, 100)).toEqual([50]);
  });

  it("첫 점과 1월에는 연도를 붙인다", () => {
    expect(monthLabel("202606", true)).toBe("26.6월");
    expect(monthLabel("202610", false)).toBe("10월");
    expect(monthLabel("202701", false)).toBe("27.1월");
  });
});

describe("긴 추이(18개월)의 x축 글자 줄이기", () => {
  it("최대 7개 정도만 보이게 몇 칸마다", () => {
    expect(labelEvery(6)).toBe(1);
    expect(labelEvery(7)).toBe(1);
    expect(labelEvery(18)).toBe(3);
  });

  it("마우스를 올렸을 때는 연도까지", () => {
    expect(fullMonth("202509")).toBe("2025년 9월");
  });
});

describe("월 이름 칸", () => {
  it("마지막 달에서 거꾸로 같은 간격이라 마지막 두 칸이 붙지 않는다", () => {
    const idx = [...labelIndices(18)].sort((a, b) => a - b); // 18개월, 3칸마다
    expect(idx).toEqual([2, 5, 8, 11, 14, 17]);
    expect([...labelIndices(6)].length).toBe(6);
  });
});

describe("기간 변화율", () => {
  it("첫 값 대비 마지막 값", () => {
    expect(periodChange([100, null, 110])).toBe(10);
    expect(periodChange([200, 190])).toBe(-5);
    expect(periodChange([null, 100])).toBeNull();
  });
});
