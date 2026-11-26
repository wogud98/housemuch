/** 거래 목록 정렬(순수 함수). 같은 값이면 원래 순서(서버의 최신순)를 지킨다. */
export type TradeSortKey = "date" | "price";
export type SortDir = "desc" | "asc";

export function sortTrades<T extends { deal_date: string; price_krw: number }>(rows: readonly T[], key: TradeSortKey, dir: SortDir): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const d = key === "price" ? a.r.price_krw - b.r.price_krw : a.r.deal_date.localeCompare(b.r.deal_date);
      return d !== 0 ? sign * d : a.i - b.i;
    })
    .map(({ r }) => r);
}

/*
 * 정렬 선택 기억(사용자 결정 2026-11-26: 현업 방식 — 부동산 앱처럼 한 번 고른 정렬을 지역·단지를 옮기거나
 * 패널을 닫았다 열어도 유지하고, 이 브라우저에 저장해 다음 방문에도 쓴다). 지역·단지 패널이 같은 값을 쓴다.
 */
const SORT_KEY = "hm.tradeSort";
type SortPref = { key: TradeSortKey; dir: SortDir };
const DEFAULT_PREF: SortPref = { key: "date", dir: "desc" };
let pref: SortPref | null = null;
const listeners = new Set<() => void>();

export function parseSortPref(raw: string | null): SortPref {
  try {
    const v = JSON.parse(raw ?? "") as Partial<SortPref>;
    if ((v.key === "date" || v.key === "price") && (v.dir === "asc" || v.dir === "desc")) return { key: v.key, dir: v.dir };
  } catch {
    // 저장값이 없거나 깨졌으면 기본값
  }
  return DEFAULT_PREF;
}

export function getSortPref(): SortPref {
  if (pref === null) {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(SORT_KEY);
    } catch {
      // 저장소를 못 쓰면 기본값
    }
    pref = parseSortPref(raw);
  }
  return pref;
}

export function setSortPref(next: SortPref): void {
  pref = next;
  try {
    window.localStorage.setItem(SORT_KEY, JSON.stringify(next));
  } catch {
    // 저장 실패는 무시(이번 방문 동안만 유지)
  }
  listeners.forEach((l) => l());
}

export function subscribeSortPref(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export const SERVER_SORT_PREF = DEFAULT_PREF;

/** 면적 거르기(㎡ 반올림이 같은 거래만, 사용자 요청 2026-11-26). area가 null이면 전체 */
export function filterByArea<T extends { area_m2: number | null }>(rows: readonly T[], area: number | null): T[] {
  return area == null ? [...rows] : rows.filter((r) => r.area_m2 != null && Math.round(r.area_m2) === area);
}

/** 면적·층 거르기를 함께(둘 다 걸면 둘 다 맞는 거래만, 사용자 요청 2026-11-26) */
export function filterTrades<T extends { area_m2: number | null; floor: number | null }>(
  rows: readonly T[],
  f: { area: number | null; floor: number | null },
): T[] {
  return filterByArea(rows, f.area).filter((r) => f.floor == null || r.floor === f.floor);
}
