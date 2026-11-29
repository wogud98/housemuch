import { describe, expect, it } from "vitest";

import { capByMain, MINIMAP_BELOW_MAIN, MINIMAP_MIN_ZOOM, miniMapVisible } from "./miniMap";

// 미니맵은 고른 지역·오른쪽 패널과 상관없이 단지·3D 단계면 늘 보이고, 지금 보는 지점의 동을 따라간다(사용자 요청 2026-11-28)
describe("미니맵을 보일 때", () => {
  it("단지·3D 단계면 고른 지역이 없어도 보인다", () => {
    expect(miniMapVisible("complex", false)).toBe(true);
  });
  it("그 밖의 단계와 휴대폰 폭은 숨김", () => {
    expect(miniMapVisible("dong", false)).toBe(false);
    expect(miniMapVisible("sido", false)).toBe(false);
    expect(miniMapVisible("complex", true)).toBe(false);
  });
});

describe("미니맵 확대는 큰 지도보다 축소", () => {
  it("큰 지도 - 3 단계를 넘지 않는다(보는 범위가 틀을 다 덮지 않게)", () => {
    expect(capByMain(13, 15)).toBe(15 - MINIMAP_BELOW_MAIN);
    expect(capByMain(11, 15)).toBe(11);
  });
  it("동 경계 타일이 없는 확대로는 내려가지 않는다", () => {
    expect(capByMain(12, 10)).toBe(MINIMAP_MIN_ZOOM);
  });
});
