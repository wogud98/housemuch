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
