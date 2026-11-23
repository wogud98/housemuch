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
 */
export const HIDDEN_BASEMAP_LAYERS = ["poi_r1", "poi_r7", "poi_r20", "poi_transit"] as const;

/** 배경 지도의 OpenMapTiles 벡터 소스 이름. 역 표시가 이 소스를 쓴다. */
export const BASEMAP_VECTOR_SOURCE = "openmaptiles";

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
  return ["interpolate", ["linear"], ["zoom"], 13, round2(0.72 * k), 15, round2(0.35 * k)];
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
export const SELECTION_WIDTH = 3;

/**
 * 선택 테두리 움직임(사용자 결정 3번안, 2026-11-23): 나타남 0.5초 → 빛이 두 번 숨쉬기(각 1.4초) → 멈춤.
 * t = 선택한 뒤 지난 시간(ms). 돌려주는 값: 선 굵기(px), 빛 세기(0~1), 끝났는지.
 * "경계를 따라 그려지는" 효과는 경계선 모양 API가 생기면 나타남 단계에 더한다.
 */
export const SELECTION_APPEAR_MS = 500;
export const SELECTION_BREATH_MS = 1400;
export const SELECTION_BREATHS = 2;
const GLOW_PEAK = 0.55;
const GLOW_LOW = 0.2;
const GLOW_REST = 0.35;

export function selectionFrame(t: number): { width: number; glow: number; done: boolean } {
  if (t <= 0) return { width: 0, glow: 0, done: false };
  if (t < SELECTION_APPEAR_MS) {
    const k = 1 - Math.pow(1 - t / SELECTION_APPEAR_MS, 3); // 끝에서 감속(ease-out)
    return { width: round2(SELECTION_WIDTH * k), glow: round2(GLOW_PEAK * k), done: false };
  }
  const b = t - SELECTION_APPEAR_MS;
  const total = SELECTION_BREATH_MS * SELECTION_BREATHS;
  if (b >= total) return { width: SELECTION_WIDTH, glow: GLOW_REST, done: true };
  // 한 번 숨쉬기 = 밝음 → 어두움 → 밝음 (코사인 곡선이라 양 끝이 부드럽다). 마지막 숨은 쉼 상태로 내려앉는다.
  const phase = (b % SELECTION_BREATH_MS) / SELECTION_BREATH_MS;
  const wave = (1 + Math.cos(phase * 2 * Math.PI)) / 2; // 1 → 0 → 1
  const last = b >= total - SELECTION_BREATH_MS;
  const top = last ? GLOW_PEAK + (GLOW_REST - GLOW_PEAK) * phase : GLOW_PEAK;
  return { width: SELECTION_WIDTH, glow: round2(GLOW_LOW + (top - GLOW_LOW) * wave), done: false };
}
