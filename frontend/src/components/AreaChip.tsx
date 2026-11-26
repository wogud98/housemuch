"use client";

import { formatArea, useAreaUnit } from "@/lib/areaUnit";

/**
 * 거래 줄의 면적: 누르면 그 면적 거래만 보고, 한 번 더 누르면 풀린다(사용자 요청 2026-11-26).
 * 걸러진 면적은 파란 칩으로 표시.
 */
export default function AreaChip({
  area,
  active,
  onToggle,
  unit = "㎡",
}: {
  area: number;
  active: boolean;
  onToggle: (a: number) => void;
  unit?: "㎡" | "층"; // 층 거르기에도 같은 모양을 쓴다
}) {
  const areaUnit = useAreaUnit();
  const text = unit === "층" ? `${area}층` : formatArea(area, areaUnit);
  return (
    <button
      type="button"
      onClick={() => onToggle(area)}
      aria-pressed={active}
      title={active ? `${unit === "층" ? "층" : "면적"} 거르기 풀기` : `${text} 거래만 보기`}
      className={`rounded px-1 tabular-nums underline decoration-dotted underline-offset-2 transition-colors duration-200 hover:bg-[rgba(0,113,227,0.08)] hover:text-[#0058b0] ${
        active ? "bg-[rgba(0,113,227,0.12)] font-semibold text-[#0058b0] no-underline" : ""
      }`}
    >
      {text}
    </button>
  );
}

/** 목록 머리의 "84㎡만 ×"·"13층만 ×" 표시(누르면 그 거르기만 풀림) */
export function AreaFilterBadge({ area, onClear, cls, unit = "㎡" }: { area: number; onClear: () => void; cls: string; unit?: "㎡" | "층" }) {
  const areaUnit = useAreaUnit();
  const text = unit === "층" ? `${area}층` : formatArea(area, areaUnit);
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={`${text} 거르기 풀기`}
      className={`${cls} flex min-h-7 items-center gap-1 rounded-full bg-[rgba(0,113,227,0.12)] px-2.5 text-[12px] font-semibold text-[#0058b0] hover:bg-[rgba(0,113,227,0.18)]`}
    >
      {text}만
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}
