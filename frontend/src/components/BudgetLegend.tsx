"use client";

import { FillSwatch } from "@/components/ColorSwatch";
import { overBudgetFill, SHARE_STEPS } from "@/lib/budgetMap";
import { useColorAssist } from "@/lib/colorAssist";
import { NO_DATA_STRIPE } from "@/lib/colors";
import type { SwatchFill } from "@/lib/pattern";

/**
 * '살 수 있는 곳' 지도 범례(사용자 요청 2026-11-26): 색이 무엇을 뜻하는지 지도 옆에서 바로 보이게(색은 살 수 있는 곳 테마).
 * 색 = 최근 1년 거래 중 내 최대 집값 이하로 팔린 비율(lib/budgetMap). 시세 범례처럼 접고 펼 수 있다.
 */
export default function BudgetLegend({
  collapsed,
  onCollapsedChange,
  count,
  steps,
}: {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  count: { inside: number; total: number; level: string } | null;
  steps: readonly string[]; // 살 수 있는 곳 테마의 4단계 색(lib/mapTheme budgetSteps)
}) {
  // 맨 앞 "없음" 칸: 색 구분 돕기면 지도처럼 옅은 바탕 + 회색 점무늬
  const assist = useColorAssist();
  const fills: SwatchFill[] = [overBudgetFill(assist), ...steps.map((color) => ({ color }))];

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => onCollapsedChange(false)}
        aria-expanded={false}
        aria-label="살 수 있는 곳 범례 펼치기(색이 진할수록 예산 안 거래가 많음)"
        title="범례 펼치기"
        className="hm-glass flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-[12px] font-semibold text-[#1d1d1f]"
      >
        <span className="text-[#6e6e73]">Low</span>
        <span className="flex h-3 w-16 gap-[2px] overflow-hidden rounded-[3px]" aria-hidden="true">
          {fills.map((f, i) => (
            <FillSwatch key={i} fill={f} className="h-full flex-1" />
          ))}
        </span>
        <span>High</span>
      </button>
    );
  }

  return (
    <section aria-label="살 수 있는 곳 범례" className="hm-glass w-[20rem] rounded-2xl px-4 py-3 text-xs text-[#1d1d1f]">
      {/* 머리 줄 전체가 접기 단추(지도 설정 창처럼, 2026-11-26) */}
      <button
        type="button"
        onClick={() => onCollapsedChange(true)}
        aria-expanded={true}
        aria-label="범례 접기 · 내 예산으로 살 수 있는 거래 비율"
        className="group -mx-1 -my-1 flex w-[calc(100%+0.5rem)] items-start justify-between gap-3 rounded-lg px-1 py-1 text-left hover:bg-[rgba(118,118,128,0.08)]"
      >
        <span className="text-[13px] font-semibold leading-snug">
          내 예산으로 살 수 있는 거래 비율
          <span className="block text-[12px] font-normal text-[#6e6e73]">최근 1년 거래 중 내 최대 집값 이하로 팔린 비율</span>
        </span>
        <span className="grid size-6 flex-none place-items-center rounded-full text-[#6e6e73] group-hover:text-[#1d1d1f]" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>
      <div className="mt-2 flex h-3 w-full gap-[2px] overflow-hidden rounded-[4px]" aria-hidden="true">
        {fills.map((f, i) => (
          <FillSwatch key={i} fill={f} className="h-full flex-1" />
        ))}
      </div>
      <div className="mt-1 grid grid-cols-5 text-[11px] tabular-nums text-[#3a3a3c]">
        <span>없음</span>
        {SHARE_STEPS.map((s) => (
          <span key={s.label}>{s.label}</span>
        ))}
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-[#6e6e73]">
        <span
          aria-hidden="true"
          className="inline-block size-2.5 rounded-sm ring-1 ring-neutral-300"
          style={{ background: `repeating-linear-gradient(135deg, ${NO_DATA_STRIPE} 0 1px, transparent 1px 4px)` }}
        />
        빗금: 거래가 5건 미만이라 칠하지 않음
      </p>
      {/* 곳 수 줄은 늘 자리를 둔다: 확대 단계를 바꿔 새로 셀 때 줄이 생겼다 없어지며 범례·예산 패널이 들썩이지 않게(2026-11-26) */}
      <p className="mt-1.5 text-[12px] tabular-nums">
        {count ? (
          <>
            예산 안 거래가 있는 {count.level} <b className="tabular-nums">{count.inside.toLocaleString("ko-KR")}</b>곳 / {count.total.toLocaleString("ko-KR")}곳
          </>
        ) : (
          <span className="text-[#8e8e93]">세는 중…</span>
        )}
      </p>
    </section>
  );
}
