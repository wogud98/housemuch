"use client";

import { useEffect, useState } from "react";

import TradeSort from "@/components/TradeSort";

import { type ComplexDetail, fetchComplexDetail } from "@/lib/api";
import { formatKrw, perPyeong } from "@/lib/colors";
import { type SortDir, type TradeSortKey, sortTrades } from "@/lib/tradeSort";

const TYPE_LABEL = { apartment: "아파트", officetel: "오피스텔", row_house: "연립·다세대", detached: "단독·다가구" };

/** 단지 마커를 누르면 뜨는 패널: 단지 정보와 거래 내역. */
export default function ComplexPanel({
  complexId,
  onClose,
  onOpenRegion,
}: {
  complexId: number;
  onClose: () => void;
  onOpenRegion: (code: string) => void;
}) {
  const [result, setResult] = useState<{ id: number; detail?: ComplexDetail; error?: string } | null>(null);
  // 거래 목록 정렬(기본: 날짜 내림차순 = 최신순)
  const [sortKey, setSortKey] = useState<TradeSortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const detail = result?.id === complexId ? (result.detail ?? null) : null;
  const error = result?.id === complexId ? (result.error ?? null) : null;

  useEffect(() => {
    const controller = new AbortController();
    fetchComplexDetail(complexId, { signal: controller.signal })
      .then((d) => setResult({ id: complexId, detail: d }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setResult({ id: complexId, error: e instanceof Error ? e.message : "불러오지 못했습니다" });
      });
    return () => controller.abort();
  }, [complexId]);

  return (
    <section
      aria-label="단지 상세"
      className="hm-sheet flex max-h-[60dvh] w-full flex-col overflow-hidden sm:max-h-[calc(100dvh-var(--hm-top,1rem)-5.5rem)] sm:w-[23.75rem]"
    >
      <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0">
          <h2 className="truncate text-[26px] font-bold leading-tight tracking-[-0.03em]">{detail?.name ?? "불러오는 중"}</h2>
          {detail && (
            <p className="mt-0.5 truncate text-[13px] text-[#6e6e73]">
              {TYPE_LABEL[detail.housing_type]}
              {detail.build_year && ` · ${detail.build_year}년`} · {detail.address}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid size-[30px] shrink-0 place-items-center rounded-full bg-[rgba(118,118,128,0.14)] text-[#6e6e73] hover:text-[#1d1d1f]"
          aria-label="닫기"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto overscroll-contain px-4 pb-4 [&>*]:shrink-0">
        {error && (
          <p role="alert" className="text-sm text-[#c4251b]">
            {error}
          </p>
        )}
        {!detail && !error && <p className="text-sm text-[#6e6e73]">불러오는 중입니다…</p>}
        {detail && (
          <>
            {detail.median_per_m2 != null && (
              <div className="hm-group px-4 py-3.5">
                <p className="text-[13px] text-[#6e6e73]">최근 12개월 거래 {detail.n}건 평당 중위가</p>
                <p className="text-[34px] font-bold leading-tight tracking-[-0.03em] tabular-nums">{formatKrw(perPyeong(detail.median_per_m2))}</p>
              </div>
            )}
            <div className="hm-group overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
                <h3 className="text-[13px] font-semibold text-[#1d1d1f]">거래 내역</h3>
                {detail.trades.length > 1 && (
                  <TradeSort sortKey={sortKey} dir={sortDir} onChange={(k, d) => { setSortKey(k); setSortDir(d); }} />
                )}
              </div>
              {detail.trades.length === 0 ? (
                <p className="px-4 pb-3 text-[13px] text-[#6e6e73]">거래가 없습니다.</p>
              ) : (
                <ul className="divide-y divide-[#e5e5ea] text-[14px]">
                  {sortTrades(detail.trades, sortKey, sortDir).map((t, i) => (
                    <li key={`${t.deal_date}-${i}`} className="flex items-baseline justify-between gap-3 px-4 py-2.5 tabular-nums">
                      <span className="text-[#3a3a3c]">
                        {t.deal_date.replaceAll("-", ".")}
                        {t.area_m2 != null && ` · ${Math.round(t.area_m2)}㎡`}
                        {t.floor != null && ` · ${t.floor}층`}
                      </span>
                      <span className="font-semibold">{formatKrw(t.price_krw)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button
              type="button"
              onClick={() => onOpenRegion(detail.region_code)}
              className="self-start text-xs text-[#8a4b00] underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-[#0a84ff]"
            >
              이 동네 시세 보기
            </button>
            <p className="text-[11px] text-[#6e6e73]">계약이 취소된 거래는 시세에서 뺐습니다 · 출처: {detail.source}</p>
          </>
        )}
      </div>
    </section>
  );
}
