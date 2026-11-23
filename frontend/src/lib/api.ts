/**
 * backend API 호출. 응답 형식은 backend/app/schemas/stats.py와 맞춘다.
 */

import { getApiBaseUrl } from "./config";

export type RegionLevel = "sido" | "sigungu" | "dong";
export type HousingType = "apartment" | "officetel" | "row_house" | "detached";

export interface RegionValue {
  code: string;
  value: number | null;
  n: number;
  period_months: number;
  high_dispersion: boolean;
}

export interface MapStats {
  base_ym: string;
  level: RegionLevel;
  housing_type: HousingType;
  metric: "median_per_m2" | "median_price_krw";
  breaks: number[];
  items: RegionValue[];
  source: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function statsUrl(
  params: { level: RegionLevel; type: HousingType; baseYm?: string },
  base = getApiBaseUrl(),
): string {
  const q = new URLSearchParams({ level: params.level, type: params.type });
  if (params.baseYm) q.set("base_ym", params.baseYm);
  return `${base}/stats?${q.toString()}`;
}

export async function fetchMapStats(
  params: { level: RegionLevel; type: HousingType; baseYm?: string },
  init?: RequestInit,
): Promise<MapStats> {
  const res = await fetch(statsUrl(params), init);
  if (!res.ok) throw new ApiError(res.status, `시세를 불러오지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as MapStats;
}

export interface TrendPoint {
  base_ym: string;
  value: number | null;
  n: number;
  period_months: number;
}

export interface TradeRow {
  deal_date: string;
  price_krw: number;
  area_m2: number | null;
  floor: number | null;
  complex_name: string | null;
  dong_name: string;
}

export interface RegionDetail {
  code: string;
  name: string;
  full_name: string;
  level: RegionLevel;
  housing_type: HousingType;
  metric: "median_per_m2" | "median_price_krw";
  trend: TrendPoint[];
  latest: TrendPoint | null;
  min_price_krw: number | null;
  max_price_krw: number | null;
  high_dispersion: boolean;
  recent_trades: TradeRow[];
  source: string;
}

export function regionUrl(code: string, type: HousingType, base = getApiBaseUrl()): string {
  return `${base}/regions/${encodeURIComponent(code)}?${new URLSearchParams({ type }).toString()}`;
}

export async function fetchRegionDetail(code: string, type: HousingType, init?: RequestInit): Promise<RegionDetail> {
  const res = await fetch(regionUrl(code, type), init);
  if (!res.ok) throw new ApiError(res.status, `지역 정보를 불러오지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as RegionDetail;
}

export interface SearchItem {
  kind: "region" | "complex";
  code: string;
  level: RegionLevel;
  name: string;
  subtitle: string;
  housing_type: HousingType | null;
  bbox: [number, number, number, number] | null;
}

export function searchUrl(q: string, base = getApiBaseUrl()): string {
  return `${base}/search?${new URLSearchParams({ q }).toString()}`;
}

export async function fetchSearch(q: string, init?: RequestInit): Promise<SearchItem[]> {
  const res = await fetch(searchUrl(q), init);
  if (!res.ok) throw new ApiError(res.status, `검색하지 못했습니다 (HTTP ${res.status})`);
  return ((await res.json()) as { items: SearchItem[] }).items;
}

export interface ComplexMarker {
  id: number;
  name: string;
  lng: number;
  lat: number;
  n: number;
  median_per_m2: number | null;
  last_deal_date: string | null;
}

export interface ComplexDetail {
  id: number;
  name: string;
  housing_type: HousingType;
  address: string;
  region_code: string;
  build_year: number | null;
  lng: number | null;
  lat: number | null;
  n: number;
  median_per_m2: number | null;
  trades: TradeRow[];
  source: string;
}

/** bbox는 소수 넷째 자리(약 10m)로 반올림한다. 조금 움직일 때마다 다른 주소가 되어 캐시가 안 맞는 것을 줄인다. */
export function complexesUrl(bbox: [number, number, number, number], type: HousingType, base = getApiBaseUrl()): string {
  const b = bbox.map((v) => v.toFixed(4)).join(",");
  return `${base}/complexes?${new URLSearchParams({ bbox: b, type }).toString()}`;
}

export async function fetchComplexMarkers(
  bbox: [number, number, number, number],
  type: HousingType,
  init?: RequestInit,
): Promise<ComplexMarker[]> {
  const res = await fetch(complexesUrl(bbox, type), init);
  if (!res.ok) throw new ApiError(res.status, `단지를 불러오지 못했습니다 (HTTP ${res.status})`);
  return ((await res.json()) as { items: ComplexMarker[] }).items;
}

export async function fetchComplexDetail(id: number, init?: RequestInit): Promise<ComplexDetail> {
  const res = await fetch(`${getApiBaseUrl()}/complexes/${id}`, init);
  if (!res.ok) throw new ApiError(res.status, `단지 정보를 불러오지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as ComplexDetail;
}

/** 단지 마커 목록 → 지도 GeoJSON. 라벨(평당 가격)도 여기서 만들어 지도는 그리기만 한다. */
export function markersToGeoJSON(markers: readonly ComplexMarker[], label: (m: ComplexMarker) => string) {
  return {
    type: "FeatureCollection" as const,
    features: markers.map((m) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [m.lng, m.lat] },
      properties: { id: m.id, name: m.name, label: label(m) },
    })),
  };
}

/** 생활 시설(T-010). 지도 칩 3개가 그대로 종류다. */
export type FacilityKind = "school" | "hospital" | "store";

export interface FacilityMarker {
  id: number;
  kind: FacilityKind;
  category: string; // 초등학교, 종합병원, 대형마트, 전통시장 등
  name: string;
  lng: number;
  lat: number;
}

export function facilitiesUrl(bbox: [number, number, number, number], kinds: readonly FacilityKind[], base = getApiBaseUrl()): string {
  const params = new URLSearchParams({ bbox: bbox.map((v) => v.toFixed(4)).join(",") });
  for (const k of kinds) params.append("kinds", k);
  return `${base}/facilities?${params.toString()}`;
}

export async function fetchFacilityMarkers(
  bbox: [number, number, number, number],
  kinds: readonly FacilityKind[],
  init?: RequestInit,
): Promise<FacilityMarker[]> {
  const res = await fetch(facilitiesUrl(bbox, kinds), init);
  if (!res.ok) throw new ApiError(res.status, `생활 시설을 불러오지 못했습니다 (HTTP ${res.status})`);
  return ((await res.json()) as { items: FacilityMarker[] }).items;
}

export function facilitiesToGeoJSON(items: readonly FacilityMarker[]) {
  return {
    type: "FeatureCollection" as const,
    features: items.map((f) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [f.lng, f.lat] },
      properties: { id: f.id, kind: f.kind, category: f.category, name: f.name },
    })),
  };
}

/** 선택한 지역 경계선(테두리 애니메이션용, 약 5m 단순화). 없으면 오류. */
export async function fetchRegionOutline(code: string, init?: RequestInit): Promise<{ type: string; coordinates: unknown }> {
  const res = await fetch(`${getApiBaseUrl()}/regions/${encodeURIComponent(code)}/outline`, init);
  if (!res.ok) throw new ApiError(res.status, `경계를 불러오지 못했습니다 (HTTP ${res.status})`);
  return ((await res.json()) as { geometry: { type: string; coordinates: unknown } }).geometry;
}
