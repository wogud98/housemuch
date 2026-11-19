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
