import { describe, expect, it } from "vitest";

import {
  AUTO_3D_PITCH,
  fillOpacity,
  HIDDEN_BASEMAP_LAYERS,
  isOverlayLayer,
  outlineLodFor,
  OUTLINE_LOD_ZOOMS,
  pitchForZoom,
  SELECTION_APPEAR_MS,
  SELECTION_BREATH_MS,
  SELECTION_TRACE_MS,
  SELECTION_WIDTH,
  selectionFrame,
  selectionOffset,
  selectionWidth,
  SUBWAY_WIDTH_STOPS,
  subwayCasingWidth,
  subwayWidth,
  STATION_FILTER,
  traceGradient,
} from "./mapStyle";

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
    // 동네 단위는 거의 불투명(배경 무늬가 얼룩처럼 비치지 않게), 15단계부터 옅게
    expect(fillOpacity(1)).toEqual(["interpolate", ["linear"], ["zoom"], 13.5, 0.88, 15.5, 0.55]);
    expect(fillOpacity(0.5)).toEqual(["interpolate", ["linear"], ["zoom"], 13.5, 0.44, 15.5, 0.28]);
    expect(fillOpacity(0)).toEqual(["interpolate", ["linear"], ["zoom"], 13.5, 0, 15.5, 0]);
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

describe("selectionFrame (선택 테두리 움직임)", () => {
  it("나타남: 0에서 시작해 0.5초 뒤 제 굵기", () => {
    expect(selectionFrame(0)).toEqual({ trace: null, width: 0, glow: 0, done: false });
    const mid = selectionFrame(SELECTION_APPEAR_MS / 2);
    expect(mid.width).toBeGreaterThan(SELECTION_WIDTH / 2); // 감속 곡선이라 절반 시간에 절반보다 굵다
    expect(selectionFrame(SELECTION_APPEAR_MS).width).toBe(SELECTION_WIDTH);
  });

  it("숨쉬기: 숨 가운데서 빛이 가장 약하다", () => {
    const peak = selectionFrame(SELECTION_APPEAR_MS).glow;
    const low = selectionFrame(SELECTION_APPEAR_MS + SELECTION_BREATH_MS / 2).glow;
    expect(low).toBeLessThan(peak);
  });

  it("두 번 숨쉰 뒤 멈추고, 쉼 상태로 끝난다", () => {
    const end = selectionFrame(SELECTION_APPEAR_MS + SELECTION_BREATH_MS * 2);
    expect(end).toEqual({ trace: null, width: SELECTION_WIDTH, glow: 0.35, done: true });
    // 마지막 숨의 끝은 쉼 상태와 이어진다(튀지 않음)
    const almost = selectionFrame(SELECTION_APPEAR_MS + SELECTION_BREATH_MS * 2 - 1);
    expect(Math.abs(almost.glow - end.glow)).toBeLessThan(0.02);
  });
});

describe("selectionFrame trace 모드 (경계를 따라 그려짐)", () => {
  it("그리는 동안은 그려진 비율이 늘고 타일 테두리는 숨긴다", () => {
    expect(selectionFrame(0, "trace").trace).toBe(0);
    // 처음부터 그려지는 게 보이도록 천천히 시작한다(감속 곡선이면 첫 0.2초에 70%가 지나가 버렸다)
    expect(selectionFrame(SELECTION_TRACE_MS * 0.1, "trace").trace).toBeLessThan(0.05);
    const mid = selectionFrame(SELECTION_TRACE_MS / 2, "trace");
    expect(mid.trace).toBe(0.5);
    expect(mid.width).toBe(0);
    const steps = [0.2, 0.4, 0.6, 0.8, 0.95].map((x) => selectionFrame(SELECTION_TRACE_MS * x, "trace").trace ?? 0);
    expect(steps).toEqual([...steps].sort((a, b) => a - b)); // 계속 늘어난다
  });

  it("다 그리면 그리는 선을 숨기고 타일 테두리로 넘긴 뒤 숨쉬기", () => {
    const after = selectionFrame(SELECTION_TRACE_MS + 1, "trace");
    expect(after.trace).toBeNull();
    expect(after.width).toBe(SELECTION_WIDTH);
    expect(selectionFrame(SELECTION_TRACE_MS + SELECTION_BREATH_MS * 2, "trace").done).toBe(true);
  });

  it("그라데이션: 그려진 비율까지만 파랗다", () => {
    expect(traceGradient(0.4)).toEqual(["interpolate", ["linear"], ["line-progress"], 0, "#0a84ff", 0.4, "#0a84ff", 0.401, "rgba(255,255,255,0)"]);
    expect(traceGradient(1, "#ff9500")).toEqual(["interpolate", ["linear"], ["line-progress"], 0, "#ff9500", 1, "#ff9500"]);
    expect(traceGradient(1)).toEqual(["interpolate", ["linear"], ["line-progress"], 0, "#0a84ff", 1, "#0a84ff"]);
  });
});

describe("선택 테두리 위치 (노선과 겹쳐도 두 색이 다 보이게)", () => {
  it("테두리를 노선 흰 테두리 바깥까지 안쪽으로 민다: 노선과 겹치지 않는다", () => {
    const off = (selectionOffset() as unknown[]).slice(3) as number[];
    const width = (selectionWidth(1) as unknown[]).slice(3) as number[];
    SUBWAY_WIDTH_STOPS.forEach(([z, subway], i) => {
      expect(off[i * 2]).toBe(z);
      // 테두리 안쪽 끝(offset - 굵기/2)이 노선 흰 테두리 바깥(노선/2 + 1)보다 바깥에 있으면 겹친다
      expect(off[i * 2 + 1] - width[i * 2 + 1] / 2).toBeGreaterThanOrEqual(subway / 2 + 1);
    });
  });

  it("나타나는 중에는 비율만큼 가늘다", () => {
    expect(selectionWidth(0)).toEqual(["interpolate", ["linear"], ["zoom"], 8, 0, 12, 0, 16, 0]);
    expect(selectionWidth(0.5)).toEqual(["interpolate", ["linear"], ["zoom"], 8, 1.25, 12, 1.5, 16, 2]);
  });

  it("노선 굵기 식은 기준값 그대로, 흰 테두리는 2px 더 굵다", () => {
    expect(subwayWidth()).toEqual(["interpolate", ["linear"], ["zoom"], 8, 0.6, 12, 1.25, 16, 2.5]);
    expect(subwayCasingWidth()).toEqual(["interpolate", ["linear"], ["zoom"], 8, 2.6, 12, 3.25, 16, 4.5]);
  });
});

describe("outlineLodFor (확대 단계에 맞는 선택 테두리 벌)", () => {
  it("지금 단계 이하에서 가장 세밀한 벌", () => {
    expect(outlineLodFor(6)).toBe("z0");
    expect(outlineLodFor(9)).toBe("z9");
    expect(outlineLodFor(9.9)).toBe("z9");
    expect(outlineLodFor(10)).toBe("orig");
    expect(outlineLodFor(16)).toBe("orig");
  });

  it("벌 목록은 확대할수록 세밀해지는 순서", () => {
    const zooms = OUTLINE_LOD_ZOOMS.map((l) => l.min_zoom);
    expect(zooms).toEqual([...zooms].sort((a, b) => a - b));
    expect(OUTLINE_LOD_ZOOMS.map((l) => l.name)).toEqual(["z0", "z9", "orig"]); // backend OUTLINE_LODS와 같음
  });
});
