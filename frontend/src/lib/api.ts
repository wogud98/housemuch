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

/** 지도 대표값: 거래가 중위값(기본, 사용자 피드백 2026-12-01: 평당가는 보기 불편) 또는 ㎡당 중위가(평당가로 보여 줌) */
export type MapMetric = "median_per_m2" | "median_price_krw";

export function statsUrl(
  params: { level: RegionLevel; type: HousingType; baseYm?: string; metric?: MapMetric },
  base = getApiBaseUrl(),
): string {
  const q = new URLSearchParams({ level: params.level, type: params.type });
  if (params.baseYm) q.set("base_ym", params.baseYm);
  if (params.metric) q.set("metric", params.metric);
  return `${base}/stats?${q.toString()}`;
}

export async function fetchMapStats(
  params: { level: RegionLevel; type: HousingType; baseYm?: string; metric?: MapMetric },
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
  prev_price_krw?: number | null; // 같은 단지·면적·층 바로 앞 거래(오르내림 표시)
  prev_deal_date?: string | null;
  complex_id?: number | null; // 지역 거래 목록에서 두 번 누르면 이 단지로 이동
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
  median_price_krw?: number | null; // 최근 12개월 거래가 중위값(알약이 범례의 거래가 선택을 따름, 예전 응답엔 없음)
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

/** 화면 범위 마커 응답: 너무 많으면 서버가 일부만 보내고 truncated=true(화면은 "더 확대" 안내) */
export interface MarkerPage<T> {
  items: T[];
  truncated: boolean;
}

export async function fetchComplexMarkers(
  bbox: [number, number, number, number],
  type: HousingType,
  init?: RequestInit,
): Promise<MarkerPage<ComplexMarker>> {
  const res = await fetch(complexesUrl(bbox, type), init);
  if (!res.ok) throw new ApiError(res.status, `단지를 불러오지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as MarkerPage<ComplexMarker>;
}

export async function fetchComplexDetail(id: number, init?: RequestInit): Promise<ComplexDetail> {
  const res = await fetch(`${getApiBaseUrl()}/complexes/${id}`, init);
  if (!res.ok) throw new ApiError(res.status, `단지 정보를 불러오지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as ComplexDetail;
}

/** 단지 마커 목록 → 지도 GeoJSON. 라벨(평당 가격)도 여기서 만들어 지도는 그리기만 한다. */
/**
 * 단지 마커 → GeoJSON. short = 평당가(없으면 이름), full = 이름 + 평당가 두 줄,
 * per_m2 = 알약 값의 바탕인 ㎡당 중위가(반올림 전, 화면에서 가장 비싼 단지를 고를 때 비교).
 */
export function markersToGeoJSON(markers: readonly ComplexMarker[], price: (m: ComplexMarker) => string | null) {
  return {
    type: "FeatureCollection" as const,
    features: markers.map((m) => {
      const p = price(m);
      return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [m.lng, m.lat] },
        properties: {
          id: m.id,
          name: m.name,
          n: m.n,
          per_m2: m.median_per_m2,
          short: p ?? m.name,
          full: p ? `${m.name}\n${p}` : m.name,
        },
      };
    }),
  };
}

/** 생활 시설(T-010). 지도 칩 3개가 그대로 종류다. */
export type FacilityKind = "school" | "kindergarten" | "hospital" | "pharmacy" | "store" | "park";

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
): Promise<MarkerPage<FacilityMarker>> {
  const res = await fetch(facilitiesUrl(bbox, kinds), init);
  if (!res.ok) throw new ApiError(res.status, `생활 시설을 불러오지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as MarkerPage<FacilityMarker>;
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

/** 선택 테두리용 바깥 경계 한 벌(확대 단계별). geometry가 null이면 그 단계에서는 너무 작아 사라진 것. */
export interface OutlineLod {
  name: string;
  min_zoom: number;
  geometry: { type: string; coordinates: unknown } | null;
}

/**
 * 선택한 지역의 바깥 경계(섬·잔 굴곡 정리). 서버가 미리 계산해 둔 값. lod를 주면 그 한 벌만 받는다
 * (화면은 지금 확대 단계의 것만 받아 전송량을 줄인다: 섬이 많은 군은 전부 받으면 1MB가 넘는다).
 */
export async function fetchRegionOutline(code: string, lod?: string, init?: RequestInit): Promise<OutlineLod[]> {
  const q = lod ? `?lod=${encodeURIComponent(lod)}` : "";
  const res = await fetch(`${getApiBaseUrl()}/regions/${encodeURIComponent(code)}/outline${q}`, init);
  if (!res.ok) throw new ApiError(res.status, `경계를 불러오지 못했습니다 (HTTP ${res.status})`);
  return ((await res.json()) as { lods: OutlineLod[] }).lods;
}

/** 은행 주담대 계산 결과(/loan/options의 bank). 입력한 소득·자산은 서버가 저장하지 않는다. 금액은 원 단위. */
export type LoanProduct = "variable" | "mixed_5y" | "periodic_5y";

export interface LoanEstimate {
  max_price: number;
  loan: number;
  binding: "ltv" | "cap" | "dsr" | "none";
  area: "regulated" | "capital" | "local";
  area_name: string | null;
  ltv_rate: number;
  loan_cap: number | null;
  dsr_limit: number;
  dsr_ratio: number;
  stress_rate: number;
  dsr_rate: number;
  monthly_payment: number;
  rate: number;
  product: LoanProduct;
  years: number;
  rate_note: string | null;
  rules_version: string;
  as_of: string;
  notes: string[];
  sources: { title: string; url: string }[];
}

/** 대출 규제지역(조정대상·투기과열 등) 목록과 합친 바깥 경계. 계산기와 같은 규칙 파일에서 온다. */
export interface RegulatedArea {
  prefix: string; // 법정동 코드 앞자리(2 = 시도 전역, 5 = 시군구)
  name: string;
  since: string;
  designations: string[];
  source: { title: string; url: string };
}

export interface RegulatedAreas {
  as_of: string;
  rules_version: string;
  items: RegulatedArea[];
  ltv_note: string;
  outline: { type: string; coordinates: unknown } | null;
}

export async function fetchRegulatedAreas(init?: RequestInit): Promise<RegulatedAreas> {
  const res = await fetch(`${getApiBaseUrl()}/loan/regulated-areas`, init);
  if (!res.ok) throw new ApiError(res.status, `규제지역을 불러오지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as RegulatedAreas;
}

/** 이 지역(법정동 코드)이 속한 규제지역. 없으면 null */
export function regulatedAreaFor(areas: readonly RegulatedArea[], code: string): RegulatedArea | null {
  return areas.find((a) => code.startsWith(a.prefix)) ?? null;
}

/** 상담 챗봇(POST /chat, /chat/stream). 로그인·동의를 마친 사용자만, 계정·기기·IP마다 3시간 구간별 질문 수 제한. 소득·자산은 서버가 저장하지 않는다(대화는 1시간 뒤 지워짐). */
export type ChatCalc = Partial<LoanEstimate> & { region?: string | null };

export interface ChatReply {
  conversation_id: string;
  turn?: number; // 이 대화의 몇 번째 답(👍/👎 보낼 때). 0이거나 없으면 평가할 수 없는 답
  kind: "answer" | "ask" | "refuse" | "error";
  answer: string;
  calc: ChatCalc | null;
  calcs?: ChatCalc[]; // 여러 지역을 말했을 때 지역마다(최대 3곳)
  loan_options?: (LoanOptions | null)[]; // calcs와 같은 순서로 은행 + 정책대출 비교(입력창을 보냈을 때만)
  sources: { title: string; doc_path: string }[];
  notices: string[];
  remaining: number;
  daily_limit: number; // 3시간 구간마다의 질문 수(서버 설정, 이름은 예전 그대로)
  reset_at?: string | null; // 질문 수가 다시 채워지는 때(ISO, 한국 시간)
  understood?: UnderstoodValue[]; // 지금까지 받은 대출 계산 값("이렇게 이해했어요")
  missing?: LoanKey[]; // 되물을 때 빠진 값(입력 칸으로 보여 줌)
}

export type LoanKey = "region_name" | "savings" | "annual_income" | "first_home";

/** 화면 입력 칸·고치기로 보내는 값. 금액은 원 단위 정수. 있으면 서버는 질문 글을 AI로 읽지 않고 이 값으로 계산한다 */
export interface LoanValues {
  region_name?: string;
  savings?: number;
  annual_income?: number;
  first_home?: boolean;
}

export interface UnderstoodValue {
  key: string;
  label: string;
  display: string;
  value: string | number | boolean;
}

export async function postChat(question: string, conversationId: string | null, init?: RequestInit): Promise<ChatReply> {
  const res = await fetch(`${getApiBaseUrl()}/chat`, {
    ...init,
    method: "POST",
    credentials: "include", // 로그인했으면 질문 수를 계정 기준으로
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, conversation_id: conversationId }),
  });
  if (!res.ok) {
    let detail = `상담 응답을 받지 못했습니다 (HTTP ${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // 본문이 JSON이 아니면 기본 문구
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as ChatReply;
}

/** 로그인(ADR-0006). 세션은 HttpOnly 쿠키라 화면 코드는 값을 볼 수 없고, 요청에 credentials: "include"만 붙인다. */
export interface Me {
  logged_in: boolean;
  nickname: string | null;
  provider: "google" | "kakao" | null;
  needs_consent: boolean;
  policy_version: string;
}

const CSRF_HEADERS = { "X-Requested-With": "housemuch" };

export function loginUrl(provider: "google" | "kakao", opts: { popup?: boolean } = {}): string {
  return `${getApiBaseUrl()}/auth/${provider}/login${opts.popup ? "?popup=true" : ""}`;
}

export async function fetchMe(init?: RequestInit): Promise<Me> {
  const res = await fetch(`${getApiBaseUrl()}/auth/me`, { ...init, credentials: "include" });
  if (!res.ok) throw new ApiError(res.status, `로그인 상태를 확인하지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as Me;
}

/** 로그인 쿠키를 싣는 요청(공통). 바꾸는 요청(POST·DELETE)에는 CSRF 헤더를. 실패하면 서버가 준 안내(detail)를 담은 ApiError */
async function memberRequest(path: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown): Promise<Response> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    credentials: "include",
    headers: {
      ...(method === "GET" ? {} : CSRF_HEADERS),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let detail = `요청을 처리하지 못했습니다 (HTTP ${res.status})`;
    try {
      const b = (await res.json()) as { detail?: unknown };
      if (typeof b.detail === "string") detail = b.detail;
    } catch {
      // 본문이 JSON이 아니면 기본 문구
    }
    throw new ApiError(res.status, detail);
  }
  return res;
}

async function authPost(path: string, method: "POST" | "DELETE", body?: unknown): Promise<void> {
  await memberRequest(path, method, body);
}

export const postConsent = () => authPost("/auth/consent", "POST", { age14: true, agree_policy: true });
export const logout = () => authPost("/auth/logout", "POST");
export const deleteAccount = () => authPost("/auth/account", "DELETE");

/** 즐겨찾기(사용자 결정 2026-11-26): 단지 또는 지역. 로그인·첫 동의를 마친 사용자만 */
export type FavoriteTarget = { complex_id: number } | { region_code: string };
export interface FavoriteItem {
  id: number;
  complex_id: number | null;
  region_code: string | null;
  name: string;
  place: string; // 단지: 소속 지역 전체 이름, 지역: 자기 전체 이름
  housing_type: HousingType | null;
  level: RegionLevel | null;
  last_deal_date: string | null; // 단지만: 가장 최근 거래(취소 제외)
  last_price_krw: number | null;
  created_at: string;
  new_trades: number; // 최근 하루 안에 우리 사이트에 올라온 거래 수(NEW)
  news: FavoriteNewsTrade[]; // NEW·신고가 거래(신고가 먼저, 그다음 최근에 올라온 순, 최대 5건). 누르면 그 단지를 연다
  new_high: boolean; // 거래일이 최근 5주 안인 신고가 거래가 있음(같은 단지·같은 면적의 그 전 최고가 초과)
}
export interface FavoriteNewsTrade {
  complex_id: number | null;
  complex_name: string | null;
  housing_type: HousingType;
  region_code: string;
  deal_date: string;
  price_krw: number;
  area_m2: number | null;
  floor: number | null;
  is_new: boolean;
  is_high: boolean;
}
export interface FavoritesResponse {
  items: FavoriteItem[];
  limit: number;
}

export const fetchFavorites = async (): Promise<FavoritesResponse> =>
  (await (await memberRequest("/me/favorites", "GET")).json()) as FavoritesResponse;
export const addFavorite = async (target: FavoriteTarget): Promise<FavoritesResponse> =>
  (await (await memberRequest("/me/favorites", "POST", target)).json()) as FavoritesResponse;
/** 상담 답에 👍(1)/👎(-1)(상담 개선 5단계). 질문·답은 서버가 가진 개인정보를 지운 글로 저장된다 */
export const postChatRating = async (body: {
  conversation_id: string;
  turn: number;
  rating: 1 | -1;
  reason?: string;
}): Promise<void> => {
  await memberRequest("/chat/rating", "POST", body);
};

/** 의견 보내기(사용자 요청 2026-11-26). 로그인하지 않아도 된다(로그인했으면 닉네임이 함께 전달됨) */
export const postFeedback = async (body: { message: string; page?: string }): Promise<void> => {
  await memberRequest("/feedback", "POST", body);
};

export const removeFavorite = async (id: number): Promise<FavoritesResponse> =>
  (await (await memberRequest(`/me/favorites/${id}`, "DELETE")).json()) as FavoritesResponse;

/** 상담 진행 단계(서버가 각 단계를 시작할 때 보낸다). */
export type ChatStage = "classify" | "calc" | "retrieve" | "write";

/**
 * 상담 질문을 보내고 진행 단계를 받는다(POST /chat/stream, Server-Sent Events).
 * 단계마다 onStage를 부르고, 끝나면 답변을 돌려준다. 서버가 보낸 오류(질문 수·몰림)는 ApiError로.
 */
export async function postChatStream(
  question: string,
  conversationId: string | null,
  onStage: (stage: ChatStage) => void,
  signal?: AbortSignal,
  values?: LoanValues,
  profile?: ChatProfile,
): Promise<ChatReply> {
  const res = await fetch(`${getApiBaseUrl()}/chat/stream`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      conversation_id: conversationId,
      ...(values ? { values } : {}),
      ...(profile ? { profile } : {}),
    }),
    signal,
  });
  if (!res.ok || !res.body) {
    let detail = `상담 응답을 받지 못했습니다 (HTTP ${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // 본문이 JSON이 아니면 기본 문구
    }
    throw new ApiError(res.status, detail);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let cut: number;
    while ((cut = buf.indexOf("\n\n")) >= 0) {
      const ev = parseSseEvent(buf.slice(0, cut));
      buf = buf.slice(cut + 2);
      if (!ev) continue;
      if (ev.event === "stage") onStage((ev.data as { stage: ChatStage }).stage);
      else if (ev.event === "result") return ev.data as ChatReply;
      else if (ev.event === "error") {
        const e = ev.data as { status: number; detail: string };
        throw new ApiError(e.status, e.detail);
      }
    }
  }
  throw new ApiError(0, "상담 응답이 중간에 끊겼습니다. 다시 시도해 주세요.");
}

/** "event: x\ndata: {...}" 한 덩어리를 읽는다. 형식이 다르면 null. */
export function parseSseEvent(block: string): { event: string; data: unknown } | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  if (data.length === 0) return null;
  try {
    return { event, data: JSON.parse(data.join("\n")) };
  } catch {
    return null;
  }
}

/** 살 수 있는 곳 히트맵(GET /stats/affordable): 지역마다 최근 12개월 거래 중 최대 집값 이하 비율 */
export interface AffordableStats {
  base_ym: string;
  level: RegionLevel;
  housing_type: HousingType;
  period_months: number;
  min_trades: number;
  items: { code: string; n: number; inside: number; share: number | null }[];
}

export function affordableUrl(
  p: {
    level: RegionLevel;
    type: HousingType;
    maxByClass: Record<"regulated" | "capital" | "local", number>;
    minAreaM2: number | null;
    // 면적 상한이 있는 대출(디딤돌 85㎡): 그 크기 이하 거래는 이 최대 집값까지(lib/budgetMap Affordability)
    capped?: { maxByClass: Record<"regulated" | "capital" | "local", number>; areaM2: number } | null;
  },
  base = getApiBaseUrl(),
): string {
  const q = new URLSearchParams({
    level: p.level,
    type: p.type,
    max_regulated: String(Math.floor(p.maxByClass.regulated)),
    max_capital: String(Math.floor(p.maxByClass.capital)),
    max_local: String(Math.floor(p.maxByClass.local)),
  });
  if (p.minAreaM2) q.set("min_area_m2", String(p.minAreaM2));
  if (p.capped) {
    q.set("capped_area_m2", String(Math.floor(p.capped.areaM2)));
    q.set("capped_max_regulated", String(Math.floor(p.capped.maxByClass.regulated)));
    q.set("capped_max_capital", String(Math.floor(p.capped.maxByClass.capital)));
    q.set("capped_max_local", String(Math.floor(p.capped.maxByClass.local)));
  }
  return `${base}/stats/affordable?${q.toString()}`;
}

export async function fetchAffordable(url: string, init?: RequestInit): Promise<AffordableStats> {
  const res = await fetch(url, init);
  if (!res.ok) throw new ApiError(res.status, `살 수 있는 곳을 계산하지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as AffordableStats;
}


// ── 상담 전 설문 "내 정보"(specs/003 6-1) ─────────────────────────────
export type HomeStatus = "no_home" | "disposal_one" | "one_home" | "multi";
/** 민감하지 않은 상황. null = 모름 */
export interface ConsultSituation {
  home: HomeStatus;
  household_head: boolean | null;
  first_home: boolean | null;
  newlywed: boolean;
  newborn: boolean;
  children: number;
  single_parent: boolean;
  fraud_victim: boolean;
  youth_dream: boolean;
  dual_income: boolean | null;
  net_assets_ok: boolean | null;
  under30_single_head: boolean | null;
}
export interface ConsultSensitive {
  disabled: boolean;
  multicultural: boolean;
}
/** 자산·소득(원) */
export interface ConsultAmounts {
  savings: number | null;
  annual_income: number | null;
  applicant_income: number | null;
  spouse_income: number | null;
  other_monthly_payment: number | null;
}
export interface ConsultProfileBody {
  situation: ConsultSituation;
  amounts: ConsultAmounts;
  save_situation: boolean;
  save_amounts: boolean;
  // 민감정보(장애·다문화)는 보내지 않는다(서버가 저장하지 않음, 2026-11-28). 계산할 때만 상담·비교 요청에 함께
}
export interface ConsultProfile {
  saved: boolean;
  situation: ConsultSituation | null;
  amounts: ConsultAmounts | null;
  confirmed_at: string | null;
  needs_recheck: boolean;
  amounts_saving_available: boolean;
  recheck_days: number;
  inactive_delete_days: number;
}
export const fetchConsultProfile = async (): Promise<ConsultProfile> =>
  (await (await memberRequest("/me/consult-profile", "GET")).json()) as ConsultProfile;
export const putConsultProfile = async (body: ConsultProfileBody): Promise<ConsultProfile> =>
  (await (await memberRequest("/me/consult-profile", "PUT", body)).json()) as ConsultProfile;
export const deleteConsultProfile = async (): Promise<void> => {
  await memberRequest("/me/consult-profile", "DELETE");
};

/** 상담 질문과 함께 보내는 입력창 값(질문에서 읽은 값보다 우선, 사용자 결정 2026-11-27) */
export interface ChatProfile {
  situation: ConsultSituation &
    ConsultSensitive & { applicant_income: number | null; spouse_income: number | null };
  amounts: ConsultAmounts;
}

// ── 은행 주담대 + 정책대출 비교(POST /loan/options, specs/003) ─────────────
export type PolicyHouseType = "apartment" | "rowhouse" | "detached" | "officetel";
export interface LoanOptionsRequest {
  region_code: string;
  savings: number;
  annual_income: number;
  other_monthly_payment: number;
  rate?: number;
  product?: LoanProduct;
  years?: 30 | 40;
  situation: ChatProfile["situation"] & { house_type?: PolicyHouseType | null };
}
export interface PolicyOption {
  key: string;
  name: string;
  family: "didimdol" | "bogeumjari";
  status: "ok" | "check" | "no"; // 가능 · 확인하면 가능 · 안 됨
  reasons: string[];
  max_price: number | null;
  loan: number | null;
  binding: string | null;
  ltv_rate: number | null;
  limit: number | null;
  rate: number | null;
  years: number | null;
  monthly_payment: number | null;
  notes: string[];
  sources: { title: string; url: string }[];
  max_area_m2: number | null; // 살 집의 전용면적 상한(㎡). null = 제한 없음
}
export interface LoanOptions {
  bank: LoanEstimate | null;
  bank_note: string | null;
  policy: PolicyOption[];
  best: string | null; // "bank" 또는 정책대출 key
  as_of: string;
  rules_version: string;
}
export async function fetchLoanOptions(req: LoanOptionsRequest, init?: RequestInit): Promise<LoanOptions> {
  const res = await fetch(`${getApiBaseUrl()}/loan/options`, {
    ...init,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
  if (res.status === 503) throw new ApiError(503, "대출 규정 확인이 필요해 지금은 계산할 수 없습니다");
  if (!res.ok) throw new ApiError(res.status, `계산하지 못했습니다 (HTTP ${res.status})`);
  return (await res.json()) as LoanOptions;
}


// ── 재리 옷장(specs/002) ─────────────────────────────────────────────
export type HatTier = "stray" | "house" | "divine" | "special";
export interface HatItem {
  key: string;
  tier: HatTier;
  owned: boolean;
  obtained_at: string | null;
}
export interface Wardrobe {
  hats: HatItem[];
  equipped: string | null; // null = 모자 없음(기본 재리)
  opens_left: number; // 오늘(한국 날짜) 더 열 수 있는 상자
  next_open_at: string | null; // 10분 대기 중이면 다시 열 수 있는 때
  odds: Record<string, number>; // stray·house·divine·miss. 다 모았으면 비어 있음
  welcome_pending: boolean; // 첫 로그인 보상(수박)을 아직 안 받음
}
export interface ChestResult {
  hat: string | null; // null = 꽝
  tier: string | null;
  wardrobe: Wardrobe;
}
export const fetchWardrobe = async (): Promise<Wardrobe> =>
  (await (await memberRequest("/me/wardrobe", "GET")).json()) as Wardrobe;
export const openChestRequest = async (): Promise<ChestResult> =>
  (await (await memberRequest("/me/wardrobe/chests", "POST")).json()) as ChestResult;
export const claimWelcomeRequest = async (): Promise<ChestResult> =>
  (await (await memberRequest("/me/wardrobe/welcome", "POST")).json()) as ChestResult;
export const putEquipped = async (key: string | null): Promise<Wardrobe> =>
  (await (await memberRequest("/me/wardrobe/equipped", "PUT", { key })).json()) as Wardrobe;
