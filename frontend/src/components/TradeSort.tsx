"use client";

import SegIndicator from "@/components/SegIndicator";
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
    <div className="flex flex-none items-center gap-1 text-[12px]">
      <div role="radiogroup" aria-label="정렬 기준" className="hm-seg hm-seg-slide flex p-[2px]">
        <SegIndicator watch={sortKey} />
        {(["date", "price"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={sortKey === k}
            onClick={() => onChange(k, dir)}
            className="hm-seg-item min-h-7 px-2.5 font-semibold"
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
        className="grid size-7 flex-none place-items-center rounded-[8px] font-semibold text-[#0066cc] hover:bg-[rgba(0,113,227,0.08)]"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform duration-300 ease-[var(--hm-ease-in-out)] motion-reduce:transition-none ${dir === "asc" ? "rotate-180" : ""}`}>
          <path d="M12 5v14" />
          <path d="m19 12-7 7-7-7" />
        </svg>
        {/* 거르기 칩이 생겨도 머리가 한 줄이도록 방향은 화살표로만(이름은 aria-label·title) */}
      </button>
    </div>
  );
}
