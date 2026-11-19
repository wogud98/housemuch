import { describe, expect, it } from "vitest";

import { carryOverlay, fillOpacity, isOverlayLayer, STATION_FILTER } from "./mapStyle";

const prev = {
  version: 8,
  sources: { openmaptiles: { a: 1 }, regions: { type: "vector" }, complexes: { type: "geojson" } },
  layers: [
    { id: "background", type: "background" },
    { id: "hm-fill-dong", type: "fill" },
    { id: "old-label", type: "symbol" },
    { id: "hm-complex-circles", type: "circle" },
    { id: "hm-complex-labels", type: "symbol" },
  ],
};
const next = {
  version: 8,
  sources: { openmaptiles: { b: 2 } },
  layers: [
    { id: "bg", type: "background" },
    { id: "water", type: "fill" },
    { id: "place-label", type: "symbol" },
    { id: "poi-label", type: "symbol" },
  ],
};

describe("carryOverlay", () => {
  it("우리 면 레이어는 첫 글자 레이어 아래, 점·글자 레이어는 맨 위", () => {
    const out = carryOverlay(prev, next);
    expect(out.layers.map((l) => l.id)).toEqual([
      "bg",
      "water",
      "hm-fill-dong",
      "place-label",
      "poi-label",
      "hm-complex-circles",
      "hm-complex-labels",
    ]);
  });

  it("우리 데이터 소스를 옮기고 배경 지도 소스는 새 것을 쓴다", () => {
    const out = carryOverlay(prev, next);
    expect(out.sources.regions).toEqual({ type: "vector" });
    expect(out.sources.complexes).toEqual({ type: "geojson" });
    expect(out.sources.openmaptiles).toEqual({ b: 2 });
  });

  it("배경 지도 레이어는 옮기지 않는다", () => {
    const ids = carryOverlay(prev, next).layers.map((l) => l.id);
    expect(ids).not.toContain("old-label");
    expect(ids).not.toContain("background");
  });

  it("처음 불러올 때(이전 스타일 없음)는 그대로", () => {
    expect(carryOverlay(undefined, next)).toBe(next);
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
