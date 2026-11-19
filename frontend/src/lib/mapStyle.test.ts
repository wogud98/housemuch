import { describe, expect, it } from "vitest";

import { AUTO_3D_PITCH, fillOpacity, HIDDEN_BASEMAP_LAYERS, isOverlayLayer, pitchForZoom, STATION_FILTER } from "./mapStyle";

describe("pitchForZoom (3D 하이브리드)", () => {
  it("13단계 이하는 언제나 내려다보는 시점(축소하면 2D로 돌아온다)", () => {
    expect(pitchForZoom(12, 60)).toBe(0);
    expect(pitchForZoom(13, 30)).toBe(0);
  });

  it("13~14 사이는 확대할수록 점점 기울어진다", () => {
    expect(pitchForZoom(13.5, 0)).toBe(AUTO_3D_PITCH / 2);
    expect(pitchForZoom(13.9, 60)).toBe(45);
  });

  it("14 이상은 언제나 비스듬한 시점(단계를 건너뛰어 확대해도)", () => {
    expect(pitchForZoom(15.4, 0)).toBe(AUTO_3D_PITCH);
    expect(pitchForZoom(14, 10)).toBe(AUTO_3D_PITCH);
  });

  it("14 이상에서 사용자가 더 기울인 각도는 유지한다", () => {
    expect(pitchForZoom(16, 60)).toBe(60);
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

describe("HIDDEN_BASEMAP_LAYERS", () => {
  it("배경 지도의 시설 아이콘만 숨기고 우리 레이어는 건드리지 않는다", () => {
    expect(HIDDEN_BASEMAP_LAYERS).toContain("poi_r1");
    expect(HIDDEN_BASEMAP_LAYERS.some(isOverlayLayer)).toBe(false);
  });
});
