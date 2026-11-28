import { describe, expect, it } from "vitest";

import {
  type Bounds,
  boundsCenter,
  edgePointer,
  mercator,
  MINIMAP_EDGE_INSET,
  MINIMAP_MAX_ZOOM,
  MINIMAP_MAX_ZOOM_OUT,
  MINIMAP_MIN_ZOOM,
  MINIMAP_PAD,
  MINIMAP_SIZE,
  miniMapCode,
  miniMapStyle,
  miniMapZoom,
  outlineFeature,
  pickedProps,
  svgPoints,
} from "./miniMap";
import { LABELS_TILES_PATH, REGIONS_TILES_PATH } from "./mapStyle";

// 역삼동 근처 약 2km × 1.7km
const DONG: Bounds = [127.02, 37.49, 127.05, 37.51];

/** 확대 z에서 두 지점 사이의 화면 거리(px, 가로·세로 중 큰 쪽) */
function spanPx(a: [number, number], b: [number, number], zoom: number): number {
  const [ax, ay] = mercator(a);
  const [bx, by] = mercator(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by)) * 512 * 2 ** zoom;
}

describe("미니맵을 보일 때", () => {
  it("동을 골라 두고 단지·3D 단계일 때만", () => {
    expect(miniMapCode("1168010100", "complex", false)).toBe("1168010100");
    expect(miniMapCode("1168010100", "dong", false)).toBeNull(); // 아직 2D 단계
    expect(miniMapCode(null, "complex", false)).toBeNull();
  });

  it("시·도·시·군·구를 고른 것은 동이 아니라 숨김", () => {
    expect(miniMapCode("1100000000", "complex", false)).toBeNull();
    expect(miniMapCode("1168000000", "complex", false)).toBeNull();
  });

  it("선택 테두리를 받지 못했으면 숨김(맞출 기준이 없음)", () => {
    expect(miniMapCode("1168010100", "complex", true)).toBeNull();
  });
});

describe("미니맵 확대", () => {
  it("보는 지점이 동 안이면 동이 여백까지 꼭 맞는 확대", () => {
    const z = miniMapZoom(DONG, boundsCenter(DONG));
    // 동의 긴 변이 (틀 - 양쪽 여백)과 같다
    const wide = spanPx([DONG[0], DONG[1]], [DONG[2], DONG[3]], z);
    expect(wide).toBeCloseTo(MINIMAP_SIZE - 2 * MINIMAP_PAD, 0);
    expect(miniMapZoom(DONG, null)).toBe(z);
  });

  it("보는 지점이 멀어지면 담길 만큼만 더 축소한다(가운데는 동 그대로)", () => {
    const fit = miniMapZoom(DONG, null);
    const look: [number, number] = [127.08, 37.5]; // 동 가운데에서 동쪽으로 약 4km
    const z = miniMapZoom(DONG, look);
    expect(z).toBeLessThan(fit);
    expect(z).toBeGreaterThanOrEqual(fit - MINIMAP_MAX_ZOOM_OUT);
    // 보는 지점이 가장자리 안쪽 경계에 딱 닿는다
    expect(spanPx(boundsCenter(DONG), look, z)).toBeCloseTo(MINIMAP_SIZE / 2 - MINIMAP_EDGE_INSET, 0);
  });

  it("아주 멀면 정해 둔 만큼까지만 축소(그 밖은 가장자리 화살표)", () => {
    const fit = miniMapZoom(DONG, null);
    expect(miniMapZoom(DONG, [129.0, 35.1])).toBeCloseTo(fit - MINIMAP_MAX_ZOOM_OUT, 6);
  });

  it("경계가 점 하나여도 무한히 확대하지 않는다", () => {
    expect(miniMapZoom([127, 37.5, 127, 37.5], null)).toBe(MINIMAP_MAX_ZOOM);
    expect(miniMapZoom([127, 37.5, 127, 37.5], [127, 37.5])).toBe(MINIMAP_MAX_ZOOM);
  });

  it("동 경계 타일이 없는 확대(9 미만)로는 내려가지 않는다", () => {
    const huge: Bounds = [127.5, 37.0, 128.3, 37.6]; // 아주 넓은 면
    expect(miniMapZoom(huge, null)).toBe(MINIMAP_MIN_ZOOM);
    expect(miniMapZoom(huge, [130, 37])).toBe(MINIMAP_MIN_ZOOM);
  });
});

describe("가장자리 화살표", () => {
  const c = MINIMAP_SIZE / 2;
  it("틀 안이면 없음", () => {
    expect(edgePointer([c, c])).toBeNull();
    expect(edgePointer([c + 50, c - 50])).toBeNull();
  });

  it("오른쪽 밖이면 오른쪽 안쪽 경계에, 0°", () => {
    const a = edgePointer([MINIMAP_SIZE + 100, c]);
    expect(a).not.toBeNull();
    expect(a!.x).toBeCloseTo(MINIMAP_SIZE - MINIMAP_EDGE_INSET, 6);
    expect(a!.y).toBeCloseTo(c, 6);
    expect(a!.angle).toBeCloseTo(0, 6);
  });

  it("위로 밖이면 위쪽 경계에, -90°(화면 좌표는 아래가 +)", () => {
    const a = edgePointer([c, -400]);
    expect(a!.y).toBeCloseTo(MINIMAP_EDGE_INSET, 6);
    expect(a!.angle).toBeCloseTo(-90, 6);
  });

  it("대각선은 가운데에서 그 지점으로 가는 직선 위", () => {
    const a = edgePointer([c - 300, c + 300]);
    expect(a!.x).toBeCloseTo(MINIMAP_EDGE_INSET, 6);
    expect(a!.y).toBeCloseTo(MINIMAP_SIZE - MINIMAP_EDGE_INSET, 6);
    expect(a!.angle).toBeCloseTo(135, 6);
  });
});

describe("보는 범위 다각형", () => {
  it("SVG points 값, 숫자가 아니면 그리지 않음", () => {
    expect(
      svgPoints([
        [0, 0],
        [10.04, 0],
        [10, 5.55],
      ]),
    ).toBe("0.0,0.0 10.0,0.0 10.0,5.5");
    expect(svgPoints([[Number.NaN, 0]])).toBe("");
  });
});

describe("미니맵 지도 스타일", () => {
  const outline = {
    type: "LineString",
    coordinates: [
      [127.02, 37.49],
      [127.05, 37.51],
    ],
  };

  it("큰 지도와 같은 경계·이름 타일과 같은 글꼴 주소, 선택 테두리 데이터를 그대로", () => {
    const style = miniMapStyle({ origin: "http://x", glyphs: "https://g/{fontstack}/{range}.pbf", code: "1168010100", outline });
    expect(style.glyphs).toBe("https://g/{fontstack}/{range}.pbf");
    expect(style.sources.regions).toEqual({ type: "vector", url: `pmtiles://http://x${REGIONS_TILES_PATH}` });
    expect(style.sources.labels).toEqual({ type: "vector", url: `pmtiles://http://x${LABELS_TILES_PATH}` });
    expect((style.sources.selection as { data: unknown }).data).toEqual(outlineFeature(outline));
    const picked = style.layers.find((l) => l.id === "picked") as { filter: unknown };
    expect(picked.filter).toEqual(pickedProps("1168010100").fillFilter);
    expect(style.layers.some((l) => l.id === "names")).toBe(true);
  });

  it("글꼴 주소가 없으면 이름 층을 뺀다(경계만)", () => {
    const style = miniMapStyle({ origin: "http://x", glyphs: undefined, code: "1168010100", outline: null });
    expect(style.glyphs).toBeUndefined();
    expect(style.layers.some((l) => l.id === "names")).toBe(false);
    expect((style.sources.selection as { data: unknown }).data).toEqual({ type: "FeatureCollection", features: [] });
  });
});
