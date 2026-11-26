"use client";

import { useEffect, useMemo, useState } from "react";

import AreaChip, { AreaFilterBadge } from "@/components/AreaChip";
import AreaUnitSwitch from "@/components/AreaUnitSwitch";
import BackButton from "@/components/BackButton";
import PanelResizer from "@/components/PanelResizer";
import PriceArrow from "@/components/PriceArrow";
import { latestInUnit } from "@/lib/priceChange";
import Presence from "@/components/Presence";
import TradeSort from "@/components/TradeSort";

import { type ComplexDetail, fetchComplexDetail } from "@/lib/api";
import { formatKrw, formatKrwExact, perPyeong } from "@/lib/colors";
import { filterTrades, sortTrades } from "@/lib/tradeSort";
import { useTradeSort } from "@/lib/useTradeSort";

const TYPE_LABEL = { apartment: "아파트", officetel: "오피스텔", row_house: "연립·다세대", detached: "단독·다가구" };

/** 단지 마커를 누르면 뜨는 패널: 단지 정보와 거래 내역. */
export default function ComplexPanel({
  complexId,
  onClose,
  onBack,
}: {
  complexId: number;
  onClose: () => void;
  onBack?: () => void; // 되돌아갈 화면이 있으면 머리에 "‹ 이전"
}) {
  const [result, setResult] = useState<{ id: number; detail?: ComplexDetail; error?: string } | null>(null);
  // 거래 목록 정렬: 한 번 고르면 지역·단지를 옮겨도, 다음 방문에도 유지(기본 최신순, lib/tradeSort)
  const { sortKey, sortDir, setSort } = useTradeSort();
  // 면적 거르기: 거래 줄의 ㎡를 누르면 그 면적만, 다시 누르면 풀림. 다른 지역·단지로 바뀌면 풀린다
  const [areaFilter, setAreaFilter] = useState<number | null>(null);
  const toggleArea = (a: number) => setAreaFilter((f) => (f === a ? null : a));
  // 층 거르기: 면적 거르기와 함께 쓸 수 있다(둘 다 걸면 같은 면적·같은 층만)
  const [floorFilter, setFloorFilter] = useState<number | null>(null);
  const toggleFloor = (fl: number) => setFloorFilter((f) => (f === fl ? null : fl));
  const [filterFor, setFilterFor] = useState(complexId);
  if (filterFor !== complexId) {
    setFilterFor(complexId);
    setAreaFilter(null);
    setFloorFilter(null);
  }
  const detail = result?.id === complexId ? (result.detail ?? null) : null;
  // 같은 조건에서 가장 최근 거래(그 거래의 오르내림만 색): 목록마다 한 번만 계산(줄마다 다시 세면 거래 수의 제곱만큼 느려짐)
  const latestSet = useMemo(() => latestInUnit(detail?.trades ?? []), [detail]);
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
      className="hm-sheet flex max-h-[60dvh] w-full flex-col overflow-hidden sm:max-h-[calc(100dvh-var(--hm-top,1rem)-5.5rem)] sm:w-[var(--hm-panel-w,23.75rem)] sm:max-w-[calc(100vw-2rem)] relative"
    >
      <PanelResizer />
      <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0">
          {onBack && <BackButton onBack={onBack} />}
          <h2 className="truncate text-[26px] font-bold leading-tight tracking-[-0.03em]">{detail?.name ?? "불러오는 중"}</h2>
          {detail && (
            <p className="mt-0.5 truncate text-[13px] text-[#6e6e73]">
              {TYPE_LABEL[detail.housing_type]}
              {detail.build_year && ` · ${detail.build_year}년`} · {detail.address}
            </p>
          )}
        </div>
        {/* 면적 단위 [㎡ | 평] + 닫기 */}
        <div className="flex shrink-0 items-center gap-2">
          <AreaUnitSwitch />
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
        </div>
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
              {/* 머리는 늘 한 줄: 제목·거르기 칩은 남는 폭 안에서(칩은 넘치면 잘림), 정렬은 오른쪽 고정 */}
              <div className="flex flex-nowrap items-center justify-between gap-2 px-4 pb-1 pt-3">
                <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden [&>h3]:flex-none [&>*]:whitespace-nowrap">
                  <h3 className="text-[13px] font-semibold text-[#1d1d1f]">거래 내역</h3>
                  <Presence value={areaFilter} render={(a, cls) => <AreaFilterBadge area={a} cls={cls} onClear={() => setAreaFilter(null)} />} />
                  <Presence
                    value={floorFilter}
                    render={(fl, cls) => <AreaFilterBadge area={fl} unit="층" cls={cls} onClear={() => setFloorFilter(null)} />}
                  />
                </span>
                {detail.trades.length > 1 && (
                  <TradeSort sortKey={sortKey} dir={sortDir} onChange={(k, d) => setSort({ key: k, dir: d })} />
                )}
              </div>
              {detail.trades.length === 0 ? (
                <p className="px-4 pb-3 text-[13px] text-[#6e6e73]">거래가 없습니다.</p>
              ) : (
                <ul className="divide-y divide-[#e5e5ea] text-[14px]">
                  {sortTrades(filterTrades(detail.trades, { area: areaFilter, floor: floorFilter }), sortKey, sortDir).map((t, i) => (
                    <li key={`${t.deal_date}-${t.price_krw}-${t.area_m2}-${t.floor}-${t.complex_name ?? ""}-${i}`} className="flex items-center justify-between gap-3 px-4 py-2.5 tabular-nums transition-colors duration-150 hover:bg-[rgba(0,113,227,0.07)]">
                      {/* 날짜·면적·층은 한 줄(넘치면 말줄임), 2026-11-26 */}
                      <span className="min-w-0 truncate whitespace-nowrap text-[13px] text-[#3a3a3c]">
                        {t.deal_date.replaceAll("-", ".")}
                        {t.area_m2 != null && (
                            <>
                              {" · "}
                              <AreaChip area={Math.round(t.area_m2)} active={areaFilter === Math.round(t.area_m2)} onToggle={toggleArea} />
                            </>
                          )}
                        {t.floor != null && (
                            <>
                              {" · "}
                              <AreaChip area={t.floor} unit="층" active={floorFilter === t.floor} onToggle={toggleFloor} />
                            </>
                          )}
                      </span>
                      {/* 화살표는 늘 같은 폭의 칸에(있든 없든 금액 앞 같은 자리, 2026-11-26) */}
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="flex w-[4.75rem] justify-start">
                          <PriceArrow price={t.price_krw} prev={t.prev_price_krw} prevDate={t.prev_deal_date} dealDate={t.deal_date} area={t.area_m2} floor={t.floor} muted={!latestSet.has(t)} />
                        </span>
                        <span className="w-[6.5rem] text-right font-semibold">{formatKrwExact(t.price_krw)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <p className="text-[11px] text-[#6e6e73]">계약이 취소된 거래는 시세에서 뺐습니다 · 출처: {detail.source}</p>
          </>
        )}
      </div>
    </section>
  );
}
