/**
 * 지도 스타일 규칙: 배경 지도, 시세 색 진하기, 지하철, 3D 하이브리드(배경 지도의 building-3d 레이어 + 자동 기울임).
 */

/**
 * 배경 지도: OpenFreeMap "liberty"(건물·상점·공원·지명이 보이는 컬러 지도, 키 불필요·무보증).
 * 처음에는 시세 색이 돋보이게 회색 지도(positron)를 썼으나, 주변 건물·지형이 안 보인다는 의견으로 바꿨다(2026-11-19).
 * 무료 서비스라 바뀌거나 중단될 수 있다. 배포 전에 대안(직접 호스팅 등)을 검토한다(ADR-0003).
 */
export const BASEMAP_URL = "https://tiles.openfreemap.org/styles/liberty";
/**
 * 숨기는 배경 지도 레이어: 상점·미용실·버스정류장 같은 시설 아이콘(liberty의 poi_*).
 * 미니멀 방향에 맞춰 숨기고, 필요한 시설(역, 학교·병원·마트)은 우리 레이어로 골라서 보여 준다(사용자 결정, 2026-11-19).
 * 지명·도로 이름·물 이름은 남긴다.
 * boundary_3(시·군·구 경계 점선)도 숨긴다: 행정 경계는 우리 레이어가 그리고, 선택 테두리 안쪽에 흰 점선이 겹쳐 보였다(사용자 지적, 2026-11-23).
 */
export const HIDDEN_BASEMAP_LAYERS = ["poi_r1", "poi_r7", "poi_r20", "poi_transit", "boundary_3", "label_state"] as const;

/**
 * 배경 지도의 도시·읍·마을 이름은 이 확대부터만(사용자 결정 2026-11-27: 가장 축소한 화면에 포항시·전주시·광주 같은
 * 배경 지도 도시 이름이 시·도 이름과 섞여 보임). 행정구역 이름은 우리 레이어가 시·도(4–7)·시·군·구(7–10)·읍·면·동(12–16)으로
 * 그리므로, 배경 지명은 시·군·구 이름이 끝나는 10부터 보인다. label_state(영문·한글 도 이름)는 우리 시·도 이름과 겹쳐 숨긴다.
 */
export const BASEMAP_PLACE_LABEL_MINZOOM = 10;
export const BASEMAP_PLACE_LABELS = ["label_city", "label_city_capital", "label_town", "label_village"] as const;

/** 배경 지도의 OpenMapTiles 벡터 소스 이름. 역 표시가 이 소스를 쓴다. */
export const BASEMAP_VECTOR_SOURCE = "openmaptiles";

/** 행정구역 경계 타일. scripts/build-tiles.sh가 만들어 frontend/public/tiles/에 둔다(배포 때는 S3·CloudFront). 큰 지도와 미니맵이 함께 쓴다 */
export const REGIONS_TILES_PATH = "/tiles/regions.pmtiles";
/** 지역마다 이름 지점 1개(scripts/build-tiles.sh 6단계). 큰 지도와 미니맵이 함께 쓴다 */
export const LABELS_TILES_PATH = "/tiles/region-labels.pmtiles";

/** 지하철·광역철도 노선 타일(노선 색 포함). scripts/build-tiles.sh 4단계가 OpenStreetMap에서 만든다. */
export const SUBWAY_TILES_PATH = "/tiles/subway.pmtiles";

/** 우리가 만든 레이어 이름 앞에 붙이는 글자. 배경 지도 레이어와 구분하는 기준이다. */
export const OVERLAY_PREFIX = "hm-";
export const isOverlayLayer = (id: string) => id.startsWith(OVERLAY_PREFIX);

/**
 * 시세 색 투명도. strength 0~1(사용자 슬라이더). 확대할수록 옅어지는 기본 동작에 곱한다.
 * 0이면 시세 색을 끈다.
 */
export function fillOpacity(strength: number): unknown[] {
  const k = Math.min(Math.max(strength, 0), 1);
  // 동네 단위(13.5단계 이하)는 거의 불투명하게: 반투명이면 배경 지도의 공원·건물 무늬가 얼룩처럼 비쳐
  // "곰팡이처럼" 보였다(사용자 지적, 2026-11-23). 3D 단계에서도 색이 사라지지 않게 15.5단계에서 55%까지만 옅게.
  return ["interpolate", ["linear"], ["zoom"], 13.5, round2(0.88 * k), 15.5, round2(0.55 * k)];
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * 3D 하이브리드(항상 켜짐): 건물이 3D로 보이는 단계에서는 비스듬한 시점, 그보다 멀리서는 내려다보는 시점.
 * 배경 지도의 3D 건물이 14단계부터 그려져서 같은 단계로 맞췄다. 확대·축소 모두 자동(사용자 결정, 2026-11-19).
 * - 13단계 이하: 0°(내려다봄, 2D)
 * - 13~14: 확대할수록 0° → 50°로 점점 기울어짐(축소하면 반대로)
 * - 14 이상: 최소 50°(비스듬히, 3D). 오른쪽 버튼으로 더 기울이는 것(최대 60°)과 방향 돌리기만 허용
 */
export const AUTO_3D_ZOOM = 14;
export const FLAT_BELOW_ZOOM = 13;
export const AUTO_3D_PITCH = 50;

/**
 * 카메라가 움직일 때마다(애니메이션 매 프레임) 기울기를 정한다. MapLibre setTransformCameraUpdate에서 부른다.
 * 확대 단계만 보고 매번 계산하므로, 휠로 단계를 건너뛰거나 검색으로 바로 이동해도 시점이 어긋나지 않는다.
 * (처음 방식: 확대가 끝난 뒤 따로 기울임 → 연속 스크롤에서 애니메이션이 끊겨 2D로 안 돌아왔다)
 * @param requested 이번 움직임이 원래 만들려던 기울기(사용자가 오른쪽 버튼으로 기울인 값 포함)
 */
export function pitchForZoom(zoom: number, requested: number): number {
  if (zoom <= FLAT_BELOW_ZOOM) return 0;
  if (zoom >= AUTO_3D_ZOOM) return Math.max(requested, AUTO_3D_PITCH);
  return round2(((zoom - FLAT_BELOW_ZOOM) / (AUTO_3D_ZOOM - FLAT_BELOW_ZOOM)) * AUTO_3D_PITCH);
}

/** 노선 색: 노선 타일의 colour 속성(공식 노선 색). */
export const SUBWAY_COLOR = ["get", "colour"];
/**
 * 역: poi 레이어의 class가 railway(세부 subclass: subway 지하철역, station 기차역).
 * 실제 데이터로 확인함(2026-11-19, 대전 탄방·시청·정부청사역). 버스 정류장은 class bus / subclass bus_stop.
 */
export const STATION_FILTER = ["==", ["get", "class"], "railway"];
/** 한글 이름이 있으면 그것을, 없으면 기본 이름을 쓴다. */
export const KOREAN_NAME = ["coalesce", ["get", "name:ko"], ["get", "name"]];

/**
 * 우리가 직접 붙이는 섬 이름. 배경 지도에는 독도가 12단계부터 "독도리"(마을 이름)로만 나와서,
 * 전국을 볼 때도 제주도처럼 한글 이름이 보이게 한다(사용자 요청, 2026-11-19). 좌표: 동도·서도 사이.
 */
export const ISLAND_LABELS = {
  type: "FeatureCollection" as const,
  features: [
    {
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [131.8682, 37.2412] },
      properties: { name: "독도" },
    },
  ],
};

/** 선택한 지역 테두리: 애플 시스템 블루. 선 + 바깥쪽 은은한 빛 두 겹. */
export const SELECTION_COLOR = "#0a84ff";
/** 지도 색이 파랑 계열이면 파란 테두리가 묻혀서 애플 오렌지로 바꾼다(판단은 mapTheme.themeSelectionColor). */
export const SELECTION_COLOR_ON_BLUE = "#ff9500";
export const SELECTION_WIDTH = 3;
/** 글래스 효과: 선택한 지역 안쪽을 반투명 흰 막으로 살짝 밝힌다(서리 낀 유리처럼). 빛 세기에 비례해 나타난다. */
export const SELECTION_FROST = "rgba(255,255,255,0.1)"; // 얇게: 진하면 선택한 동의 시세 색을 덮었다

/**
 * 선택 테두리 움직임(사용자 결정 3번안, 2026-11-23): 경계를 따라 그려짐 0.8초 → 빛이 두 번 숨쉬기(각 1.4초) → 멈춤.
 * 경계선(/regions/{code}/outline)을 제때 못 받으면 "굵어지며 나타남" 0.5초로 대신한다(mode "appear").
 * t = 선택한 뒤 지난 시간(ms). 돌려주는 값:
 *  - trace: 그려진 비율 0~1(그리는 중), null이면 그리는 선을 숨긴다(다 그렸거나 appear 모드)
 *  - width: 지도 타일 테두리 굵기(px), glow: 바깥 빛 세기(0~1), done: 끝났는지
 */
export const SELECTION_TRACE_MS = 800;
export const SELECTION_APPEAR_MS = 500;
export const SELECTION_BREATH_MS = 1400;
export const SELECTION_BREATHS = 2;
const GLOW_PEAK = 0.55;
const GLOW_LOW = 0.2;
const GLOW_REST = 0.35;
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
// 그리기는 천천히 시작 → 빨라짐 → 천천히 끝(처음부터 그려지는 게 보이게). 감속만 쓰면 첫 0.2초에 70%가 지나가 버렸다(사용자 지적)
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export interface SelectionFrame {
  trace: number | null;
  width: number;
  glow: number;
  done: boolean;
}

export function selectionFrame(t: number, mode: "trace" | "appear" = "appear"): SelectionFrame {
  const intro = mode === "trace" ? SELECTION_TRACE_MS : SELECTION_APPEAR_MS;
  if (t <= 0) return { trace: mode === "trace" ? 0 : null, width: 0, glow: 0, done: false };
  if (t < intro) {
    if (mode === "trace") {
      const k = easeInOut(t / intro);
      return { trace: round2(k), width: 0, glow: round2(GLOW_PEAK * k), done: false };
    }
    const k = easeOut(t / intro); // 끝에서 감속
    return { trace: null, width: round2(SELECTION_WIDTH * k), glow: round2(GLOW_PEAK * k), done: false };
  }
  const b = t - intro;
  const total = SELECTION_BREATH_MS * SELECTION_BREATHS;
  if (b >= total) return { trace: null, width: SELECTION_WIDTH, glow: GLOW_REST, done: true };
  // 한 번 숨쉬기 = 밝음 → 어두움 → 밝음 (코사인 곡선이라 양 끝이 부드럽다). 마지막 숨은 쉼 상태로 내려앉는다.
  const phase = (b % SELECTION_BREATH_MS) / SELECTION_BREATH_MS;
  const wave = (1 + Math.cos(phase * 2 * Math.PI)) / 2; // 1 → 0 → 1
  const last = b >= total - SELECTION_BREATH_MS;
  const top = last ? GLOW_PEAK + (GLOW_REST - GLOW_PEAK) * phase : GLOW_PEAK;
  return { trace: null, width: SELECTION_WIDTH, glow: round2(GLOW_LOW + (top - GLOW_LOW) * wave), done: false };
}

/** 그려진 비율 p만큼만 파랗게 칠하는 선 그라데이션(line-progress 기준). */
export function traceGradient(p: number, color: string = SELECTION_COLOR): unknown[] {
  const on = color;
  const off = "rgba(255,255,255,0)";
  if (p >= 1) return ["interpolate", ["linear"], ["line-progress"], 0, on, 1, on];
  if (p <= 0) return ["interpolate", ["linear"], ["line-progress"], 0, off, 1, off];
  return ["interpolate", ["linear"], ["line-progress"], 0, on, p, on, Math.min(p + 0.001, 1), off];
}

/** 지하철 노선 굵기(확대 단계 → px, 사용자 요청으로 처음 값의 절반, 2026-11-24). 흰 테두리는 양쪽 1px씩 더 굵다. KoreaMap 노선 레이어와 선택 테두리 위치 계산이 같이 쓴다. */
export const SUBWAY_WIDTH_STOPS = [
  [8, 0.6],
  [12, 1.25],
  [16, 2.5],
] as const;
const zoomStops = (f: (w: number) => number): unknown[] => [
  "interpolate",
  ["linear"],
  ["zoom"],
  ...SUBWAY_WIDTH_STOPS.flatMap(([z, w]) => [z, round2(f(w))]),
];
export const subwayWidth = () => zoomStops((w) => w);
export const subwayCasingWidth = () => zoomStops((w) => w + 2);

/** 선택 테두리 굵기(확대 단계 → px). k = 0~1(나타나는 중 비율). */
const SELECTION_WIDTH_STOPS = [
  [8, 2.5],
  [12, 3],
  [16, 4],
] as const;
export function selectionWidth(k: number): unknown[] {
  const c = Math.min(Math.max(k, 0), 1);
  return ["interpolate", ["linear"], ["zoom"], ...SELECTION_WIDTH_STOPS.flatMap(([z, w]) => [z, round2(w * c)])];
}

/**
 * 선택 테두리를 경계선 안쪽으로 미는 거리(px): 노선 흰 테두리 절반 + 테두리 절반.
 * 노선이 경계 위를 지나도 파란 선이 그 바로 안쪽에 나란히 붙어 노선 색과 테두리 색이 둘 다 보인다(사용자 요청, 2026-11-23).
 * 안쪽 = 선 진행 방향의 오른쪽(양수 offset): 타일의 바깥 고리는 화면 기준 시계 방향이고,
 * 경계선 API도 같은 방향으로 맞춰 보낸다(backend ST_ForcePolygonCCW: 경위도 기준 반시계 = 화면 기준 시계).
 */
const EDGE_GAP = 0.05; // 맞닿는 두 선 사이 아주 작은 여유(소수 반올림으로 겹치지 않게)
export function selectionOffset(): unknown[] {
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    ...SELECTION_WIDTH_STOPS.flatMap(([z, w], i) => [z, round2((SUBWAY_WIDTH_STOPS[i][1] + 2) / 2 + w / 2 + EDGE_GAP)]),
  ];
}

/**
 * 바다: 깊은 청록 + 빛이 일렁이는 물결무늬(사용자 참고 이미지, 2026-11-23). 무늬는 seaTexture.ts가 한 번 계산하는
 * 256px 타일 한 장이라 추가 자원이 거의 없다. 물 이름 글자는 밝게.
 */
export const SEA_COLOR = "#0f8ea6"; // 깊은 청록(물결무늬 바탕과 같은 색, 무늬를 못 쓰는 경우의 대체)
export const RIVER_COLOR = "#4cc3d6"; // 강·하천은 땅 안에서 무겁지 않게 한 단계 밝게
export const SEA_LABEL_COLOR = "#e6fbff"; // 어두운 바다 위 밝은 글자
export const SEA_LABEL_HALO = "rgba(4,60,72,0.7)";
export const SEA_PATTERN_ID = "hm-sea";
export const WATER_FILL_LAYERS = ["water"] as const;
export const WATER_LINE_LAYERS = ["waterway_river", "waterway_other", "waterway_tunnel"] as const;
export const WATER_LABEL_LAYERS = ["water_name_point_label", "water_name_line_label", "waterway_line_label"] as const;

/** 지역 경계선: 불투명 흰색으로 또렷하게(전에는 0.4px·80%라 흐릿하다는 지적, 2026-11-23). */
export const BOUNDARY_WIDTH = { sido: 1.6, sigungu: 1.6, dong: 1.2 } as const;

/** 선택 테두리 벌 이름과 시작 단계(backend app/domain/outlines.py OUTLINE_LODS와 같아야 한다). */
export const OUTLINE_LOD_ZOOMS = [
  { name: "z0", min_zoom: 0 },
  { name: "z9", min_zoom: 9 },
  // 읍·면·동이 보이는 10단계부터는 원본 경계를 그대로 따라 그림(처음 방식, 사용자 결정 2026-11-23)
  { name: "orig", min_zoom: 10 },
] as const;

/** 지금 확대 단계에 쓸 벌 이름. */
export function outlineLodFor(zoom: number): string {
  let name: string = OUTLINE_LOD_ZOOMS[0].name;
  for (const l of OUTLINE_LOD_ZOOMS) if (l.min_zoom <= zoom) name = l.name;
  return name;
}

/** 재개발·재건축 등 정비구역: 서울은 서울플랜+(단계 있음), 서울 밖은 국토부 연속주제도(단계 없음). scripts/build-tiles.sh 5단계 */
export const REDEVELOPMENT_TILES_PATH = "/tiles/redevelopment.pmtiles";

/** 정비구역 추진 단계(네 묶음) 색: 시세 색(갈색·회색·파랑)·예산 색(초록)·규제지역(보라)과 겹치지 않게 */
export const REDEV_STAGES = [
  { key: "plan", label: "계획", color: "#ffcc00" },
  { key: "designated", label: "구역 지정", color: "#ff9500" },
  { key: "association", label: "조합·인가", color: "#ff2d55" },
  { key: "construction", label: "공사 중", color: "#a2845e" },
] as const;

/** 서울 밖 정비구역(연속주제도에는 추진 단계가 없다): 단계 색과 겹치지 않는 자주색 한 가지 */
export const REDEV_UNKNOWN = { key: "unknown", label: "서울 밖(단계 정보 없음)", color: "#bf3fd6" } as const;

/** MapLibre 색 식: stage_group 속성 → 색 */
export function redevColorExpression(): unknown[] {
  return ["match", ["get", "stage_group"], ...REDEV_STAGES.flatMap((s) => [s.key, s.color]), REDEV_UNKNOWN.key, REDEV_UNKNOWN.color, "#8e8e93"];
}
