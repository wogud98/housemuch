/**
 * 3D 단계 미니맵(사용자 요청 2026-11-28): 단지 단계(확대 14 이상)면 고른 지역과 상관없이, 작은 지도에
 * 지금 보는 지점이 속한 동 전체·둘레 동 경계와 이름·큰 지도가 지금 보는 범위를 함께 보여 준다(components/MiniMap.tsx).
 * 여기에는 순수 계산만 둔다(테스트): 언제 보이나, 미니맵 확대, 가장자리 화살표, 미니맵 지도 스타일.
 */
import type { MapOptions } from "maplibre-gl";

import { LABELS_TILES_PATH, REGIONS_TILES_PATH } from "@/lib/mapStyle";
import type { ZoomStageKey } from "@/lib/zoomScale";

export type LngLat = [number, number];
export type Bounds = [number, number, number, number]; // [서, 남, 동, 북]
type Pixel = [number, number];
type StyleSpecification = Exclude<MapOptions["style"], string | undefined>;

/** 미니맵 한 변(px). 픽셀 테마의 16칸 격자(16 × 11) */
export const MINIMAP_SIZE = 176;
/** 고른 동 둘레에 남기는 여백(px): 이웃 동이 어느 쪽에 있는지 보이게 */
export const MINIMAP_PAD = 40;
/** 보는 지점이 고른 동에서 멀어지면 이만큼까지 더 축소해 담는다(그보다 멀면 가장자리 화살표) */
export const MINIMAP_MAX_ZOOM_OUT = 1.5;
/** 동 경계 타일이 들어 있는 가장 낮은 확대(backend domain/boundaries ZOOM_RANGE 읍·면·동 9–13). 더 축소하면 동이 안 그려진다 */
export const MINIMAP_MIN_ZOOM = 9;
/** 미니맵을 가장 확대하는 한계(아주 작은 동·잘못된 경계로 무한히 확대하지 않게) */
export const MINIMAP_MAX_ZOOM = 16;
/** 보는 지점이 아직 어느 동인지 모를 때(처음·다른 동으로 넘어갈 때) 보는 지점을 가운데 두고 그리는 확대. 동 서너 개가 들어온다 */
export const MINIMAP_FOLLOW_ZOOM = 12.5;
/** 미니맵은 큰 지도보다 적어도 이만큼 축소: 큰 지도가 보는 범위(네 귀퉁이)가 미니맵보다 커져 틀을 다 덮지 않게 */
export const MINIMAP_BELOW_MAIN = 3;
/** 보는 지점 표시가 미니맵 가장자리에서 떨어져 있어야 하는 거리(px). 화살표도 이 안쪽에 그린다 */
export const MINIMAP_EDGE_INSET = 12;

/**
 * 미니맵을 보일 때(아니면 지도 인스턴스도 만들지 않는다): 단지·3D 단계(확대 단계 눈금의 "단지·3D", 확대 14 이상 —
 * lib/zoomScale stageAt)이고 휴대폰 폭이 아니며 오른쪽 패널이 닫혀 있을 때.
 * 패널이 열리면 숨긴다(사용자 피드백 2026-12-01: 패널과 미니맵이 함께 있으면 지도를 너무 많이 가림. 패널이 이미 고른 곳을 알려 줌).
 * 휴대폰 폭은 화면이 좁고 오른쪽 패널이 아래 시트라 자리가 없다.
 */
export function miniMapVisible(stage: ZoomStageKey, phone: boolean, panelOpen = false): boolean {
  return stage === "complex" && !phone && !panelOpen;
}

/** MapLibre가 쓰는 0단계 세계 폭(px). 확대 z의 세계 폭은 512 × 2^z */
const WORLD_PX = 512;

/** 경도·위도 → 웹 메르카토르 0~1 좌표(지도 화면과 같은 투영) */
export function mercator([lng, lat]: LngLat): Pixel {
  const phi = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return [(lng + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2];
}

/** 가운데에서 메르카토르 거리 d가 화면 반쪽 half(px) 안에 들어가는 가장 큰 확대 */
function zoomForSpan(d: number, half: number): number {
  return d > 0 ? Math.log2(half / (d * WORLD_PX)) : Number.POSITIVE_INFINITY;
}

/** 미니맵 가운데: 보는 동 경계 상자의 가운데(그 동 안에서 큰 지도를 움직여도 미니맵은 동을 기준으로 둔다) */
export function boundsCenter([w, s, e, n]: Bounds): LngLat {
  return [(w + e) / 2, (s + n) / 2];
}

/**
 * 미니맵 확대: 고른 동이 여백(pad)까지 다 들어오는 확대가 기준이다. 큰 지도가 보는 지점(look)이 그 밖이면
 * 담길 때까지 더 축소하되 MINIMAP_MAX_ZOOM_OUT 단계까지만(동이 너무 작아지지 않게), 동 타일이 있는 MINIMAP_MIN_ZOOM 아래로는 가지 않는다.
 * 가운데는 늘 동 가운데라 보는 지점이 움직여도 동과 이웃 이름이 제자리에 있다.
 */
export function miniMapZoom(bounds: Bounds, look: LngLat | null, size = MINIMAP_SIZE, pad = MINIMAP_PAD): number {
  const [cx, cy] = mercator(boundsCenter(bounds));
  const [x0, y0] = mercator([bounds[0], bounds[3]]); // 북서
  const [x1, y1] = mercator([bounds[2], bounds[1]]); // 남동
  const half = size / 2;
  const fit = Math.min(
    MINIMAP_MAX_ZOOM,
    zoomForSpan(Math.max(cx - x0, x1 - cx), half - pad),
    zoomForSpan(Math.max(cy - y0, y1 - cy), half - pad),
  );
  let zoom = fit;
  if (look) {
    const [lx, ly] = mercator(look);
    zoom = Math.min(fit, zoomForSpan(Math.max(Math.abs(lx - cx), Math.abs(ly - cy)), half - MINIMAP_EDGE_INSET));
  }
  const floor = Math.max(MINIMAP_MIN_ZOOM, fit - MINIMAP_MAX_ZOOM_OUT);
  return Math.max(floor, Math.min(zoom, fit));
}

/** 미니맵 확대를 큰 지도 확대 - MINIMAP_BELOW_MAIN 이하로(동 타일이 있는 MINIMAP_MIN_ZOOM 아래로는 가지 않음) */
export function capByMain(zoom: number, mainZoom: number): number {
  return Math.max(MINIMAP_MIN_ZOOM, Math.min(zoom, mainZoom - MINIMAP_BELOW_MAIN));
}

export interface MiniCamera {
  center: LngLat;
  zoom: number;
}

/**
 * 미니맵이 가야 할 자리: 보는 동(bounds)이 있고 보는 지점이 그 동 틀 안(축소 여유 포함)에 담기면 동 가운데·동이 꼭 맞는 확대,
 * 아니면(동을 아직 모름·강·바다·동 밖으로 멀리 나감) 보는 지점을 가운데 두고 따라간다. 둘 다 큰 지도 - 3 이하로.
 * 경계를 넘을 때 바로 따라가기로 바꾸지 않고 동 틀을 유지하며 축소해 담는다(새 동을 찾는 동안 화면이 두 번 튀지 않게).
 */
export function miniMapCamera(bounds: Bounds | null, look: LngLat, mainZoom: number, size = MINIMAP_SIZE): MiniCamera {
  if (bounds) {
    const center = boundsCenter(bounds);
    const zoom = capByMain(miniMapZoom(bounds, look, size), mainZoom);
    const [cx, cy] = mercator(center);
    const [lx, ly] = mercator(look);
    const px = Math.max(Math.abs(lx - cx), Math.abs(ly - cy)) * WORLD_PX * 2 ** zoom;
    if (px <= size / 2 - MINIMAP_EDGE_INSET) return { center, zoom };
  }
  return { center: look, zoom: capByMain(MINIMAP_FOLLOW_ZOOM, mainZoom) };
}

/** 미니맵 카메라가 목표로 미끄러지는 시간 상수(ms): 한 번에 남은 거리의 1 - e^(-dt/τ)만큼 다가간다(프레임 수와 상관없이 같은 빠르기) */
export const MINIMAP_GLIDE_MS = 160;

/** 한 프레임(dt ms) 동안 목표로 다가간 카메라. 충분히 가까우면 목표 그대로(끝) */
export function glide(cur: MiniCamera, target: MiniCamera, dt: number, tau = MINIMAP_GLIDE_MS): MiniCamera {
  const k = 1 - Math.exp(-Math.max(dt, 0) / tau);
  const next: MiniCamera = {
    center: [cur.center[0] + (target.center[0] - cur.center[0]) * k, cur.center[1] + (target.center[1] - cur.center[1]) * k],
    zoom: cur.zoom + (target.zoom - cur.zoom) * k,
  };
  const near =
    Math.abs(next.center[0] - target.center[0]) < 1e-6 &&
    Math.abs(next.center[1] - target.center[1]) < 1e-6 &&
    Math.abs(next.zoom - target.zoom) < 1e-3;
  return near ? target : next;
}

/** 고른 지역 테두리 기본 색(큰 지도 선택 테두리 기본 색과 같음, 테마에 따라 MiniMap이 바꿔 끼운다) */
const CHOSEN_DEFAULT_COLOR = "#0a84ff";

/** 보는 동이 바뀔 때 앞 동 강조가 사라지고 새 동 강조가 나타나는 시간(ms). 움직임 줄이기면 0 */
export const MINIMAP_FADE_MS = 350;

/** 강조 두 벌(a: picked·selection·picked-line, b: …-b). 바뀔 때마다 번갈아 쓰며 하나는 나타나고 하나는 사라진다 */
export const PICKED_SLOTS = {
  a: { fill: "picked", line: "picked-line", source: "selection" },
  b: { fill: "picked-b", line: "picked-line-b", source: "selection-b" },
} as const;
export type PickedSlot = keyof typeof PICKED_SLOTS;

/**
 * 보는 지점이 미니맵 밖이면 가장자리 화살표 자리와 방향(도, 오른쪽 0 · 시계 방향)을, 안이면 null.
 * 미니맵 가운데에서 그 지점으로 가는 직선이 안쪽 테두리(inset)와 만나는 곳에 둔다.
 */
export function edgePointer(
  p: Pixel,
  size = MINIMAP_SIZE,
  inset = MINIMAP_EDGE_INSET,
): { x: number; y: number; angle: number } | null {
  const c = size / 2;
  const dx = p[0] - c;
  const dy = p[1] - c;
  const room = c - inset;
  const t = Math.min(dx !== 0 ? room / Math.abs(dx) : Number.POSITIVE_INFINITY, dy !== 0 ? room / Math.abs(dy) : Number.POSITIVE_INFINITY);
  if (!Number.isFinite(t) || t >= 1) return null;
  return { x: c + dx * t, y: c + dy * t, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** SVG polygon points 값("x,y x,y …"). 하나라도 숫자가 아니면 빈 값(그리지 않음) */
export function svgPoints(points: Pixel[]): string {
  if (points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return "";
  return points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
}

/** 미니맵 색: 사이트 픽셀 테마(진한 테두리 #1d1d1f, 라임 #c2ff2e). 이웃 동은 조용하게, 보는 동만 라임 */
export const MINIMAP_COLORS = {
  sea: "#bfe0e6", // 동 경계 밖(바다·큰 호수): 큰 지도 바다 색을 옅게
  land: "#f4f4f1",
  line: "#a1a1a6",
  picked: "#c2ff2e",
  water: "#a9d6e5", // 강·호수(배경 지도의 물 면): 동 경계 안의 강도 물로 보이게
  ink: "#1d1d1f",
  label: "#3a3a3c",
} as const;

/**
 * 미니맵 위 띠의 동 이름: 바로 위 단계(구·시·군) + 동. 경계 타일의 전체 이름에서 뒤 두 낱말(backend dong_label과 같은 규칙).
 * "서울특별시 서초구 잠원동" → "서초구 잠원동", "경기도 수원시 장안구 파장동" → "장안구 파장동", 세종은 "세종특별자치시 조치원읍" 그대로.
 * 예전엔 이름 타일을 먼저 찾고 없으면 경계 타일 이름을 써서, 이름 지점이 담긴 타일이 아직 없을 때 "서울특별시 …"로 바뀌어 보였다
 */
export function placeLabel(fullName: string): string {
  const parts = fullName.split(/\s+/).filter(Boolean);
  return parts.length >= 2 ? parts.slice(-2).join(" ") : fullName.trim();
}

/** "서초구 잠원동" → "잠원동": 지역 이름 타일의 동 이름은 위 단계가 붙어 있어(backend dong_label) 작은 지도에서는 뒤만 쓴다 */
const DONG_ONLY = ["slice", ["get", "label"], ["+", ["index-of", " ", ["get", "label"]], 1]];
const IS_DONG = ["==", ["get", "level"], "dong"];

/**
 * 고른 동에 따라 바뀌는 스타일 값(처음 스타일과 고른 동을 바꿀 때가 함께 쓴다): 라임으로 칠할 동, 이름 굵기·크기·색,
 * 겹칠 때 고른 동 이름을 먼저 남기는 순서.
 * 이름 자리는 바꾸지 않는다(사용자 요청 2026-11-28: 고른 동 이름을 아래로 옮기면 경계선과 겹쳤다). 제자리에서 굵고 진하게만.
 */
export function pickedProps(code: string) {
  const picked = ["==", ["get", "code"], code];
  return {
    fillFilter: ["all", IS_DONG, picked],
    textFont: ["case", picked, ["literal", ["Noto Sans Bold"]], ["literal", ["Noto Sans Regular"]]],
    textSize: ["case", picked, 12, 10],
    sortKey: ["case", picked, 0, 1],
    textColor: ["case", picked, MINIMAP_COLORS.ink, MINIMAP_COLORS.label],
  };
}

/**
 * 미니맵 지도 스타일: 큰 지도와 같은 행정구역·지역 이름 PMTiles(같은 프로토콜이라 이미 받은 조각 정보를 다시 쓴다)와 글꼴 주소.
 * 배경 지도는 쓰지 않는다(작은 틀에서 길·건물은 읽히지 않고, 받을 것만 늘어난다).
 * 고른 동 테두리는 큰 지도의 선택 테두리 데이터(outline)를 그대로 받아 그린다(selection 소스).
 * 글꼴 주소가 없으면 이름 층을 뺀다(글자 없이 경계만).
 */
export function miniMapStyle(opts: {
  origin: string;
  glyphs: string | undefined;
  code: string;
  outline: { type: string; coordinates: unknown } | null;
  fadeMs?: number;
  /** 큰 지도 배경 지도의 벡터 소스 정의(있으면 물 면만 그린다: 법정동 경계는 강까지 덮어 강이 안 보였다) */
  water?: unknown;
}): StyleSpecification {
  const { origin, glyphs, code, outline, fadeMs = MINIMAP_FADE_MS, water } = opts;
  const p = pickedProps(code);
  const fade = { duration: fadeMs, delay: 0 };
  return {
    version: 8,
    ...(glyphs ? { glyphs } : {}),
    sources: {
      regions: { type: "vector", url: `pmtiles://${origin}${REGIONS_TILES_PATH}` },
      labels: { type: "vector", url: `pmtiles://${origin}${LABELS_TILES_PATH}` },
      selection: { type: "geojson", data: outlineFeature(outline) as never },
      "selection-b": { type: "geojson", data: outlineFeature(null) as never },
      chosen: { type: "geojson", data: outlineFeature(null) as never },
      ...(water ? ({ water } as unknown as StyleSpecification["sources"]) : {}),
    },
    layers: [
      { id: "sea", type: "background", paint: { "background-color": MINIMAP_COLORS.sea } },
      {
        id: "land",
        type: "fill",
        source: "regions",
        "source-layer": "regions",
        filter: IS_DONG as never,
        paint: { "fill-color": MINIMAP_COLORS.land },
      },
      {
        id: "picked",
        type: "fill",
        source: "regions",
        "source-layer": "regions",
        filter: p.fillFilter as never,
        paint: { "fill-color": MINIMAP_COLORS.picked, "fill-opacity": 0.9, "fill-opacity-transition": fade },
      },
      {
        id: "picked-b",
        type: "fill",
        source: "regions",
        "source-layer": "regions",
        filter: pickedProps("").fillFilter as never,
        paint: { "fill-color": MINIMAP_COLORS.picked, "fill-opacity": 0, "fill-opacity-transition": fade },
      },
      // 강·호수: 동 면 위에(동 안의 강도 물로), 경계선·이름 아래에
      ...(water
        ? [
            {
              id: "water",
              type: "fill" as const,
              source: "water",
              "source-layer": "water", // OpenMapTiles 스키마의 물 면
              paint: { "fill-color": MINIMAP_COLORS.water },
            },
          ]
        : []),
      {
        id: "lines",
        type: "line",
        source: "regions",
        "source-layer": "regions",
        filter: IS_DONG as never,
        paint: { "line-color": MINIMAP_COLORS.line, "line-width": 0.8 },
      },
      {
        id: "picked-line",
        type: "line",
        source: "selection",
        layout: { "line-join": "round" },
        paint: { "line-color": MINIMAP_COLORS.ink, "line-width": 2, "line-opacity": 1, "line-opacity-transition": fade },
      },
      {
        id: "picked-line-b",
        type: "line",
        source: "selection-b",
        layout: { "line-join": "round" },
        paint: { "line-color": MINIMAP_COLORS.ink, "line-width": 2, "line-opacity": 0, "line-opacity-transition": fade },
      },
      // 큰 지도에서 고른 지역의 테두리: 큰 지도 선택 테두리와 같은 색(MiniMap이 바꿔 끼움), 흰 테두리 위에
      {
        id: "chosen-casing",
        type: "line",
        source: "chosen",
        layout: { "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": 4.5, "line-opacity": 0.9 },
      },
      {
        id: "chosen-line",
        type: "line",
        source: "chosen",
        layout: { "line-join": "round" },
        paint: { "line-color": CHOSEN_DEFAULT_COLOR, "line-width": 2.5 },
      },
      ...(glyphs
        ? [
            {
              id: "names",
              type: "symbol" as const,
              source: "labels",
              "source-layer": "labels",
              filter: IS_DONG as never,
              layout: {
                "text-field": DONG_ONLY as never,
                "text-font": p.textFont as never,
                "text-size": p.textSize as never,
                "text-padding": 4, // 축소했을 때 이름이 빽빽하지 않게(겹치면 덜 중요한 이름을 뺀다)
                "symbol-sort-key": p.sortKey as never,
              },
              paint: {
                "text-color": p.textColor as never,
                "text-halo-color": "rgba(255,255,255,0.92)",
                "text-halo-width": 1.4,
              },
            },
          ]
        : []),
    ],
  };
}

/** 선택 테두리 도형 → GeoJSON(없으면 빈 묶음) */
export function outlineFeature(outline: { type: string; coordinates: unknown } | null): unknown {
  return outline ? { type: "Feature", geometry: outline, properties: {} } : { type: "FeatureCollection", features: [] };
}
