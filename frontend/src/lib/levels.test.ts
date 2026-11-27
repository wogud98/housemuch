import { describe, expect, it } from "vitest";

import { COMPLEX_MIN_ZOOM } from "./zoomScale";
import { clampZoomToLevel, DONG_VIEW_ZOOM, LEVEL_ZOOM, levelForZoom, levelOfCode, regionViewZoom } from "./levels";

// backend app/domain/boundaries.py ZOOM_RANGE와 같은 값이어야 한다(타일에 도형이 들어 있는 범위).
const TILE_ZOOM = { sido: [0, 7], sigungu: [6, 10], dong: [9, 13] } as const;

describe("levelForZoom", () => {
  it("멀리서는 시·도, 가까이 갈수록 시·군·구, 읍·면·동", () => {
    expect(levelForZoom(5)).toBe("sido");
    expect(levelForZoom(7)).toBe("sigungu");
    expect(levelForZoom(9.9)).toBe("sigungu");
    expect(levelForZoom(10)).toBe("dong");
    expect(levelForZoom(16)).toBe("dong");
  });

  it("화면에 보이는 확대 범위가 타일에 도형이 있는 범위 안에 있다(빈 화면 방지)", () => {
    expect(LEVEL_ZOOM.sido.max).toBeLessThanOrEqual(TILE_ZOOM.sido[1]);
    expect(LEVEL_ZOOM.sigungu.min).toBeGreaterThanOrEqual(TILE_ZOOM.sigungu[0]);
    expect(LEVEL_ZOOM.sigungu.max).toBeLessThanOrEqual(TILE_ZOOM.sigungu[1]);
    expect(LEVEL_ZOOM.dong.min).toBeGreaterThanOrEqual(TILE_ZOOM.dong[0]);
  });
});

describe("clampZoomToLevel", () => {
  it("고른 단계가 보이는 확대 범위로 맞춘다", () => {
    expect(levelForZoom(clampZoomToLevel("dong", 9.2))).toBe("dong");
    expect(levelForZoom(clampZoomToLevel("sido", 8.5))).toBe("sido");
    expect(levelForZoom(clampZoomToLevel("sigungu", 11))).toBe("sigungu");
    expect(clampZoomToLevel("dong", 18)).toBe(13.4); // 시세 색이 가장 진하고 3D 전인 단계에서 멈춘다
  });
});

describe("지역으로 이동할 때 확대", () => {
  it("코드로 단계를 안다", () => {
    expect(levelOfCode("1100000000")).toBe("sido");
    expect(levelOfCode("1165000000")).toBe("sigungu");
    expect(levelOfCode("1165010600")).toBe("dong");
    expect(levelOfCode("4182025021")).toBe("ri");
  });
  it("동은 크기와 상관없이 같은 확대(마커가 보이는 단계), 시·군·구는 경계에 맞춘 확대", () => {
    expect(regionViewZoom("1165010600", 16.8)).toBe(DONG_VIEW_ZOOM); // 작은 동
    expect(regionViewZoom("4182025000", 12.1)).toBe(DONG_VIEW_ZOOM); // 큰 면
    expect(DONG_VIEW_ZOOM).toBeGreaterThanOrEqual(COMPLEX_MIN_ZOOM); // 단지 마커·시설이 보이는 단계
    expect(regionViewZoom("1165000000", 11.2)).toBe(11.2);
    expect(regionViewZoom("1100000000", 17)).toBe(16);
  });
});
