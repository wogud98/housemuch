/**
 * 배경 지도 전환과 우리 레이어(시세 색, 단지 마커, 교통 강조, 3D 건물) 관리.
 *
 * MapLibre의 setStyle은 지도 스타일을 통째로 바꾼다. 그대로 두면 우리가 얹은 레이어·데이터가 사라지므로,
 * 바꾸기 직전 스타일에서 우리 것(이름이 OVERLAY_PREFIX로 시작)을 골라 새 스타일에 옮겨 붙인다(carryOverlay).
 */

/** 우리가 만든 레이어 이름 앞에 붙이는 글자. 배경 지도 레이어와 구분하는 기준이다. */
export const OVERLAY_PREFIX = "hm-";
/** 우리가 만든 데이터 소스. 배경 지도를 바꿔도 함께 옮긴다. */
export const OVERLAY_SOURCES = ["regions", "complexes"] as const;

export type BasemapKey = "price" | "general";

/**
 * 배경 지도(OpenFreeMap, 키 불필요·무보증). 둘 다 OpenMapTiles 구조라 우리 교통·건물 레이어가 똑같이 붙는다.
 * - price: 색이 거의 없는 회색 지도. 시세 색이 잘 보인다.
 * - general: 건물·상점·공원·지명이 보이는 컬러 지도.
 */
export const BASEMAPS: Record<BasemapKey, { label: string; url: string }> = {
  price: { label: "가격 지도", url: "https://tiles.openfreemap.org/styles/positron" },
  general: { label: "일반 지도", url: "https://tiles.openfreemap.org/styles/liberty" },
};

/** 배경 지도의 OpenMapTiles 벡터 소스 이름(두 스타일 모두 같다). 교통·건물 레이어가 이 소스를 쓴다. */
export const BASEMAP_VECTOR_SOURCE = "openmaptiles";

type Layer = { id: string; type: string; [k: string]: unknown };
type Style = { layers: Layer[]; sources: Record<string, unknown>; [k: string]: unknown };

export const isOverlayLayer = (id: string) => id.startsWith(OVERLAY_PREFIX);

/**
 * 새 배경 지도 스타일(next)에 직전 스타일(prev)의 우리 레이어·소스를 옮겨 붙인다.
 * - 면·선(시세 색, 경계선, 교통 노선, 3D 건물)은 배경 지도의 첫 글자 레이어 아래에 넣는다: 지명이 가려지지 않게.
 * - 글자·점 레이어(단지 라벨, 역 이름)는 맨 위에 둔다: 우리 정보가 배경 지명보다 앞에 보이게.
 */
export function carryOverlay(prev: Style | undefined, next: Style): Style {
  if (!prev) return next;
  const ours = prev.layers.filter((l) => isOverlayLayer(l.id));
  const below = ours.filter((l) => l.type !== "symbol" && l.type !== "circle");
  const top = ours.filter((l) => l.type === "symbol" || l.type === "circle");
  const base = next.layers.filter((l) => !isOverlayLayer(l.id));
  const firstSymbol = base.findIndex((l) => l.type === "symbol");
  const cut = firstSymbol === -1 ? base.length : firstSymbol;
  const sources = { ...next.sources };
  for (const name of OVERLAY_SOURCES) {
    if (prev.sources[name]) sources[name] = prev.sources[name];
  }
  return { ...next, sources, layers: [...base.slice(0, cut), ...below, ...base.slice(cut), ...top] };
}

/**
 * 시세 색 투명도. strength 0~1(사용자 슬라이더). 확대할수록 옅어지는 기본 동작에 곱한다.
 * 0이면 시세 색을 끈다.
 */
export function fillOpacity(strength: number): unknown[] {
  const k = Math.min(Math.max(strength, 0), 1);
  return ["interpolate", ["linear"], ["zoom"], 13, round2(0.72 * k), 15, round2(0.35 * k)];
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** 지하철·철도 노선: OpenMapTiles transportation 레이어의 class가 rail(일반 철도)·transit(지하철·경전철). */
export const RAIL_FILTER = ["match", ["get", "class"], ["rail", "transit"], true, false];
/**
 * 역: poi 레이어의 class가 railway(세부 subclass: subway 지하철역, station 기차역).
 * 실제 데이터로 확인함(2026-11-19, 대전 탄방·시청·정부청사역). 버스 정류장은 class bus / subclass bus_stop.
 */
export const STATION_FILTER = ["==", ["get", "class"], "railway"];
/** 한글 이름이 있으면 그것을, 없으면 기본 이름을 쓴다. */
export const KOREAN_NAME = ["coalesce", ["get", "name:ko"], ["get", "name"]];
