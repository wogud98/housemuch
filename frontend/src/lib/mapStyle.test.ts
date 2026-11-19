import { describe, expect, it } from "vitest";

import { AUTO_3D_PITCH, autoPitch, fillOpacity, isOverlayLayer, STATION_FILTER } from "./mapStyle";

describe("autoPitch (3D 하이브리드)", () => {
  it("3D 건물이 보이는 단계로 확대하면 기울이고, 다시 축소하면 평평하게", () => {
    expect(autoPitch(12, 14.2, true)).toBe(AUTO_3D_PITCH);
    expect(autoPitch(15, 13.5, true)).toBe(0);
  });

  it("기준선을 넘지 않으면 사용자가 정한 각도를 그대로 둔다", () => {
    expect(autoPitch(15, 16, true)).toBeNull();
    expect(autoPitch(10, 12, true)).toBeNull();
  });

  it("3D를 끄면 기준 위에서는 평평하게", () => {
    expect(autoPitch(15, 15, false)).toBe(0);
    expect(autoPitch(10, 11, false)).toBeNull();
  });
});

describe("fillOpacity / isOverlayLayer", () => {
  it("슬라이더 값을 확대 단계별 기본 투명도에 곱한다", () => {
    expect(fillOpacity(1)).toEqual(["interpolate", ["linear"], ["zoom"], 13, 0.72, 15, 0.35]);
    expect(fillOpacity(0.5)).toEqual(["interpolate", ["linear"], ["zoom"], 13, 0.36, 15, 0.18]);
    expect(fillOpacity(0)).toEqual(["interpolate", ["linear"], ["zoom"], 13, 0, 15, 0]);
    expect(fillOpacity(7)).toEqual(fillOpacity(1)); // 범위를 넘으면 잘라 낸다
  });

  it("우리 레이어는 hm- 로 시작한다", () => {
    expect(isOverlayLayer("hm-fill-sido")).toBe(true);
    expect(isOverlayLayer("building-3d")).toBe(false);
  });
});

describe("STATION_FILTER", () => {
  it("실제 데이터의 역 분류(railway)를 고른다", () => {
    expect(STATION_FILTER).toEqual(["==", ["get", "class"], "railway"]);
  });
});
