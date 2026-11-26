"use client";

import type { SortDir, TradeSortKey } from "@/lib/tradeSort";

/** 거래 목록 머리의 정렬: [날짜|가격] + 오름·내림차순 단추 */
export default function TradeSort({
  sortKey,
  dir,
  onChange,
}: {
  sortKey: TradeSortKey;
  dir: SortDir;
  onChange: (key: TradeSortKey, dir: SortDir) => void;
}) {
  return (
    <div className="flex items-center gap-1.5 text-[12px]">
      <div role="radiogroup" aria-label="정렬 기준" className="flex rounded-[8px] bg-[rgba(118,118,128,0.12)] p-[2px]">
        {(["date", "price"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={sortKey === k}
            onClick={() => onChange(k, dir)}
            className="min-h-7 rounded-[6px] px-2.5 font-semibold text-[#3a3a3c] aria-checked:bg-white aria-checked:text-[#1d1d1f] aria-checked:shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
          >
            {k === "date" ? "날짜" : "가격"}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange(sortKey, dir === "desc" ? "asc" : "desc")}
        aria-label={dir === "desc" ? "내림차순(누르면 오름차순)" : "오름차순(누르면 내림차순)"}
        title={dir === "desc" ? "내림차순" : "오름차순"}
        className="flex min-h-7 items-center gap-0.5 rounded-[8px] px-2 font-semibold text-[#0066cc] hover:bg-[rgba(0,113,227,0.08)]"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={dir === "asc" ? "rotate-180" : ""}>
          <path d="M12 5v14" />
          <path d="m19 12-7 7-7-7" />
        </svg>
        {dir === "desc" ? "내림차순" : "오름차순"}
      </button>
    </div>
  );
}
