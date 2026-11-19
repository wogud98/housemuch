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
