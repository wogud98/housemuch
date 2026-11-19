/**
 * 지도 스타일 규칙: 배경 지도, 시세 색 진하기, 지하철, 3D 하이브리드.
 */

/**
 * 배경 지도: OpenFreeMap "liberty"(건물·상점·공원·지명이 보이는 컬러 지도, 키 불필요·무보증).
 * 처음에는 시세 색이 돋보이게 회색 지도(positron)를 썼으나, 주변 건물·지형이 안 보인다는 의견으로 바꿨다(2026-11-19).
 * 무료 서비스라 바뀌거나 중단될 수 있다. 배포 전에 대안(직접 호스팅 등)을 검토한다(ADR-0003).
 */
export const BASEMAP_URL = "https://tiles.openfreemap.org/styles/liberty";
/** 배경 지도의 OpenMapTiles 벡터 소스 이름. 역 표시가 이 소스를 쓴다. */
export const BASEMAP_VECTOR_SOURCE = "openmaptiles";
/** 배경 지도가 가진 3D 건물 레이어(14단계부터). 켜고 끄기를 여기에 건다. */
export const BUILDING_3D_LAYER = "building-3d";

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
 * 3D 하이브리드: 멀리서는 2D(위에서 내려다봄), 3D 건물이 보이는 단계부터 자동으로 기울인다.
 * 배경 지도의 3D 건물이 14단계부터 그려져서 같은 단계로 맞췄다.
 */
export const AUTO_3D_ZOOM = 14;
export const AUTO_3D_PITCH = 50;

/**
 * 확대 단계가 기준선을 넘었을 때만 기울기를 바꾼다(그 밖에는 null: 사용자가 직접 정한 각도를 존중).
 * - 기준 아래 → 위로 넘어감: 기울임
 * - 기준 위 → 아래로 내려옴: 평평하게
 */
export function autoPitch(prevZoom: number, zoom: number, enabled: boolean): number | null {
  const wasAbove = prevZoom >= AUTO_3D_ZOOM;
  const isAbove = zoom >= AUTO_3D_ZOOM;
  if (!enabled) return wasAbove || isAbove ? 0 : null;
  if (!wasAbove && isAbove) return AUTO_3D_PITCH;
  if (wasAbove && !isAbove) return 0;
  return null;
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
