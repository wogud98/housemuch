import { describe, expect, it } from "vitest";

import { type Bounds, boundsCenter, glide, MINIMAP_FOLLOW_ZOOM, MINIMAP_GLIDE_MS, miniMapCamera, miniMapStyle } from "./miniMap";

// 역삼동 근처 약 2km × 1.7km
const DONG: Bounds = [127.02, 37.49, 127.05, 37.51];

// 동 경계를 넘을 때 미니맵이 뚝 끊기지 않게(사용자 요청 2026-11-28): 목표 자리 고르기와 미끄러지기
describe("미니맵이 갈 자리", () => {
  it("보는 지점이 동 안이면 동 가운데", () => {
    const cam = miniMapCamera(DONG, [127.035, 37.5], 15);
    expect(cam.center).toEqual(boundsCenter(DONG));
    expect(cam.zoom).toBeLessThanOrEqual(15 - 3);
  });
  it("동 경계를 조금 넘어도 동 틀을 유지한다(새 동을 찾는 동안 두 번 튀지 않게)", () => {
    expect(miniMapCamera(DONG, [127.052, 37.5], 15).center).toEqual(boundsCenter(DONG));
  });
  it("동을 모르거나 멀리 벗어나면 보는 지점을 따라간다", () => {
    expect(miniMapCamera(null, [127.1, 37.6], 15)).toEqual({ center: [127.1, 37.6], zoom: MINIMAP_FOLLOW_ZOOM - 0.5 });
    expect(miniMapCamera(DONG, [127.3, 37.5], 15).center).toEqual([127.3, 37.5]);
  });
});

describe("미끄러지기", () => {
  const from = { center: [127, 37.5] as [number, number], zoom: 12 };
  const to = { center: [127.01, 37.51] as [number, number], zoom: 11 };
  it("시간 상수만큼 지나면 남은 거리의 약 63%를 간다(프레임 수와 상관없이)", () => {
    const one = glide(from, to, MINIMAP_GLIDE_MS);
    expect(one.zoom).toBeCloseTo(12 - (1 - Math.exp(-1)), 5);
    let many = from;
    for (let i = 0; i < 10; i++) many = glide(many, to, MINIMAP_GLIDE_MS / 10);
    expect(many.zoom).toBeCloseTo(one.zoom, 5);
  });
  it("충분히 가까우면 목표 그 자체(멈출 때를 알 수 있게)", () => {
    expect(glide(from, to, 10_000)).toBe(to);
  });
});

describe("강조 두 벌과 강", () => {
  it("두 번째 강조 벌은 처음엔 보이지 않고, 둘 다 투명도가 천천히 바뀐다", () => {
    const style = miniMapStyle({ origin: "http://x", glyphs: undefined, code: "1168010100", outline: null, fadeMs: 350 });
    const b = style.layers.find((l) => l.id === "picked-b") as { paint: Record<string, unknown> };
    expect(b.paint["fill-opacity"]).toBe(0);
    expect(b.paint["fill-opacity-transition"]).toEqual({ duration: 350, delay: 0 });
  });
  it("배경 지도 소스를 주면 물 면을 그린다(법정동 경계가 덮은 강도 보이게)", () => {
    const water = { type: "vector", url: "https://tiles.example/planet" };
    const style = miniMapStyle({ origin: "http://x", glyphs: undefined, code: "", outline: null, water });
    expect(style.sources.water).toEqual(water);
    expect(style.layers.some((l) => l.id === "water")).toBe(true);
    const noWater = miniMapStyle({ origin: "http://x", glyphs: undefined, code: "", outline: null });
    expect(noWater.layers.some((l) => l.id === "water")).toBe(false);
  });
});
