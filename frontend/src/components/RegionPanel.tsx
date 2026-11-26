"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import AreaChip, { AreaFilterBadge } from "@/components/AreaChip";
import AreaUnitSwitch from "@/components/AreaUnitSwitch";
import BackButton from "@/components/BackButton";
import FavoriteButton from "@/components/FavoriteButton";
import PanelResizer, { PANEL_WIDTH_CLASS } from "@/components/PanelResizer";
import { latestInUnit } from "@/lib/priceChange";
import Presence from "@/components/Presence";
import TradePrice from "@/components/TradePrice";
import TradeSort from "@/components/TradeSort";
import InfoNote from "@/components/InfoNote";
import Term from "@/components/Term";
import TrendChart from "@/components/TrendChart";
import { fetchRegionDetail, type HousingType, type RegionDetail, type RegulatedArea } from "@/lib/api";
import { formatKrw, perPyeong } from "@/lib/colors";
import { filterTrades, sortTrades } from "@/lib/tradeSort";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useTradeSort } from "@/lib/useTradeSort";
import { fullMonth, monthLabel } from "@/lib/trend";

/**
 * 지역을 누르면 뜨는 상세 패널: 대표 시세, 월별 추이, 최고·최저, 최근 거래.
 * 데스크톱은 오른쪽, 휴대폰은 아래에서 올라온다.
 */
export default function RegionPanel({
  code,
  housingType,
  onClose,
  regulated = null,
  regulatedNote = "",
  onOpenComplex,
  onFitRegion,
  onLocked,
  onBack,
  onScrollPos,
  restoreScroll = null,
  onScrollRestored,
}: {
  code: string;
  housingType: HousingType;
  onClose: () => void;
  regulated?: RegulatedArea | null; // 이 지역이 속한 대출 규제지역(없으면 null)
  regulatedNote?: string; // 규제지역 대출 규제 요약
  onOpenComplex?: (complexId: number) => void; // 거래 줄을 두 번 누르면 그 단지로
  onFitRegion?: () => void; // 이 지역을 지도에 꽉 차게(지도 더블클릭과 같음). 좁은 창에서 패널이 지도를 가려 더블클릭이 어려울 때
  onLocked?: (feature: string) => void; // 로그인이 필요한 기능을 눌렀을 때(로그인 안내)
  onBack?: () => void; // 되돌아갈 화면이 있으면 머리에 "‹ 이전"
  onScrollPos?: (y: number) => void; // 본문 스크롤 위치(단지로 갔다 돌아올 때 되살리려고)
  restoreScroll?: number | null; // 되돌아왔을 때 맞출 스크롤 위치
  onScrollRestored?: () => void;
}) {
  // 결과를 요청 키와 함께 둔다. 키가 지금 요청과 다르면(다른 지역을 눌렀거나 유형을 바꿈) "불러오는 중"으로 본다.
  // 이렇게 하면 effect 안에서 state를 미리 비울 필요가 없다(응답이 왔을 때만 바꾼다).
  const key = `${code}:${housingType}`;
  const [result, setResult] = useState<{ key: string; detail?: RegionDetail; error?: string } | null>(null);
  // 거래 목록 정렬: 한 번 고르면 지역·단지를 옮겨도, 다음 방문에도 유지(기본 최신순, lib/tradeSort)
  const { sortKey, sortDir, setSort } = useTradeSort();
  // 터치가 주된 입력인 기기(휴대폰·태블릿): 거래 줄을 한 번 탭하면 단지로
  const touch = useMediaQuery("(pointer: coarse)");
  // 면적 거르기: 거래 줄의 ㎡를 누르면 그 면적만, 다시 누르면 풀림. 다른 지역·단지로 바뀌면 풀린다
  const [areaFilter, setAreaFilter] = useState<number | null>(null);
  const toggleArea = (a: number) => setAreaFilter((f) => (f === a ? null : a));
  // 층 거르기: 면적 거르기와 함께 쓸 수 있다(둘 다 걸면 같은 면적·같은 층만)
  const [floorFilter, setFloorFilter] = useState<number | null>(null);
  const toggleFloor = (fl: number) => setFloorFilter((f) => (f === fl ? null : fl));
  const [filterFor, setFilterFor] = useState(code);
  if (filterFor !== code) {
    setFilterFor(code);
    setAreaFilter(null);
    setFloorFilter(null);
  }
  const detail = result?.key === key ? (result.detail ?? null) : null;
  // 같은 조건에서 가장 최근 거래(그 거래의 오르내림만 색): 목록마다 한 번만 계산(줄마다 다시 세면 거래 수의 제곱만큼 느려짐)
  const latestSet = useMemo(() => latestInUnit(detail?.recent_trades ?? []), [detail]);
  const error = result?.key === key ? (result.error ?? null) : null;

  useEffect(() => {
    const controller = new AbortController();
    fetchRegionDetail(code, housingType, { signal: controller.signal })
      .then((d) => setResult({ key: `${code}:${housingType}`, detail: d }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setResult({ key: `${code}:${housingType}`, error: e instanceof Error ? e.message : "불러오지 못했습니다" });
      });
    return () => controller.abort();
  }, [code, housingType]);

  // 단지에서 되돌아왔으면 내용이 그려진 뒤 보던 스크롤 위치로(사용자 요청 2026-11-26)
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (restoreScroll == null || !detail || !bodyRef.current) return;
    bodyRef.current.scrollTop = restoreScroll;
    onScrollRestored?.();
  }, [restoreScroll, detail, onScrollRestored]);
  const perM2 = detail?.metric === "median_per_m2";
  // ㎡당 가격은 사람들이 익숙한 평당으로 보여 준다
  const show = (v: number) => formatKrw(perM2 ? perPyeong(v) : v);

  return (
    <section
      aria-label="지역 상세"
      data-map-cover // 지역에 맞춰 이동할 때 이 패널을 피한다(KoreaMap fitRegion)
      className={`hm-sheet relative flex max-h-[60dvh] w-full flex-col overflow-hidden sm:max-h-[calc(100dvh-var(--hm-top,1rem)-5.5rem)] ${PANEL_WIDTH_CLASS}`}
    >
      <PanelResizer />
      <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0">
          {onBack && <BackButton onBack={onBack} />}
          <h2 className="truncate text-[26px] font-bold leading-tight tracking-[-0.03em]">{detail?.name ?? "불러오는 중"}</h2>
          {detail && <p className="mt-0.5 truncate text-[13px] text-[#6e6e73]">{detail.full_name}</p>}
          {regulated && (
            <p className="mt-1.5 flex items-center text-[12px] font-medium text-[#3634a3]">
              <span className="rounded-full bg-[#5856d6]/12 px-2 py-0.5">
                <Term k="regulated">대출 규제지역</Term> · {regulated.name}
              </span>
              <InfoNote
                title={`대출 규제지역 · ${regulated.name}`}
                lines={[
                  `${regulated.designations.join(", ")} (${regulated.since}부터)`,
                  regulatedNote,
                  "자세한 한도는 상단 '살 수 있는 곳'에서 계산할 수 있습니다.",
                ]}
                sources={[regulated.source]}
              />
            </p>
          )}
        </div>
        {/* 면적 단위 [㎡ | 평] + 닫기 */}
        <div className="flex shrink-0 items-center gap-2">
          <AreaUnitSwitch />
          <FavoriteButton target={{ region_code: code }} onLocked={() => onLocked?.("즐겨찾기")} />
          {onFitRegion && (
            <button
              type="button"
              onClick={onFitRegion}
              className="grid size-[30px] shrink-0 place-items-center rounded-full bg-[rgba(118,118,128,0.14)] text-[#0066cc] hover:bg-[rgba(0,113,227,0.12)]"
              aria-label="지도에서 이 지역으로 이동"
              title="지도에서 이 지역으로 이동 · 지도 더블클릭과 같음"
            >
              {/* 조준 표시: 이 지역에 맞춰 보기 */}
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="6.5" />
                <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
                <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
              </svg>
            </button>
          )}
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

      {/* 본문만 스크롤. min-h-0: 패널 높이 안에서 줄어들어 스크롤이 생기게.
          [&>*]:shrink-0: overflow-hidden인 묶음(최근 거래 등)은 flex에서 0까지 줄어들 수 있어서, 줄지 말고 스크롤되게(2026-11-26 거래가 1건·0건만 보이던 문제) */}
      <div
        ref={bodyRef}
        onScroll={(e) => onScrollPos?.(e.currentTarget.scrollTop)}
        className="flex min-h-0 flex-col gap-3.5 overflow-y-auto overscroll-contain px-4 pb-4 [&>*]:shrink-0"
      >
        {error && (
          <p role="alert" className="text-sm text-[#c4251b]">
            {error}
          </p>
        )}
        {!detail && !error && <p className="text-sm text-[#6e6e73]">시세를 불러오는 중입니다…</p>}

        {detail && (
          <>
            {detail.latest?.value != null ? (
              <div className="hm-group px-4 py-3.5">
                <p className="text-[13px] text-[#6e6e73]">
                  {perM2 ? "평당 중위가" : "거래가 중위값"} · {monthLabel(detail.latest.base_ym, true)} 기준 최근{" "}
                  {detail.latest.period_months}개월 {detail.latest.n.toLocaleString("ko-KR")}건
                </p>
                <p className="text-[34px] font-bold leading-tight tracking-[-0.03em] tabular-nums">{show(detail.latest.value)}</p>
                {detail.min_price_krw != null && detail.max_price_krw != null && (
                  <p className="text-xs tabular-nums text-[#3a3a3c]">
                    거래가 {formatKrw(detail.min_price_krw)} ~ {formatKrw(detail.max_price_krw)}
                  </p>
                )}
                {detail.high_dispersion && (
                  <p className="mt-1 text-xs text-[#8a4b00]">
                    이 지역은 거래 가격 차이가 큽니다. 대표값만으로 판단하지 마세요.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-[#3a3a3c]">거래가 적어 대표 시세를 계산하지 않았습니다.</p>
            )}

            {detail.trend.length > 1 && (
              <div className="hm-group px-4 py-3">
                <TrendChart
                  title={`월별 ${perM2 ? "평당 중위가" : "거래가 중위값"}`}
                  points={detail.trend.map((p, i) => ({
                    label: monthLabel(p.base_ym, i === 0),
                    value: p.value,
                    full: fullMonth(p.base_ym),
                  }))}
                  format={show}
                />
              </div>
            )}

            <div className="hm-group overflow-hidden">
              {/* 머리는 늘 한 줄: 제목·거르기 칩은 남는 폭 안에서(칩은 넘치면 잘림), 정렬은 오른쪽 고정 */}
              <div className="flex flex-nowrap items-center justify-between gap-2 px-4 pb-1 pt-3">
                <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden [&>h3]:flex-none [&>*]:whitespace-nowrap">
                  <h3 className="text-[13px] font-semibold text-[#1d1d1f]">최근 거래</h3>
                  <Presence value={areaFilter} render={(a, cls) => <AreaFilterBadge area={a} cls={cls} onClear={() => setAreaFilter(null)} />} />
                  <Presence
                    value={floorFilter}
                    render={(fl, cls) => <AreaFilterBadge area={fl} unit="층" cls={cls} onClear={() => setFloorFilter(null)} />}
                  />
                </span>
                {detail.recent_trades.length > 1 && (
                  <TradeSort sortKey={sortKey} dir={sortDir} onChange={(k, d) => setSort({ key: k, dir: d })} />
                )}
              </div>
              {detail.recent_trades.length === 0 ? (
                <p className="px-4 pb-3 text-[13px] text-[#6e6e73]">최근 거래가 없습니다.</p>
              ) : (
                <ul className="divide-y divide-[#e5e5ea] text-[14px]">
                  {sortTrades(filterTrades(detail.recent_trades, { area: areaFilter, floor: floorFilter }), sortKey, sortDir).map((t, i) => (
                    <li
                      key={`${t.deal_date}-${t.price_krw}-${t.area_m2}-${t.floor}-${t.complex_name ?? ""}-${i}`}
                      // 단지 거래는 두 번 누르면 그 단지로 이동(사용자 요청 2026-11-26). 키보드는 Enter.
                      // 터치 화면은 더블탭이 확대·축소와 겹쳐 한 번 탭으로(사용자 결정 2026-11-26). 줄 안의 단추(평수·층 거르기,
                      // 오르내림 근거)를 누른 것은 이동하지 않는다
                      onDoubleClick={t.complex_id != null && onOpenComplex && !touch ? () => onOpenComplex(t.complex_id as number) : undefined}
                      onClick={
                        t.complex_id != null && onOpenComplex && touch
                          ? (e) => {
                              if (e.target instanceof Element && e.target.closest("button")) return;
                              onOpenComplex(t.complex_id as number);
                            }
                          : undefined
                      }
                      onKeyDown={
                        t.complex_id != null && onOpenComplex
                          ? (e) => e.key === "Enter" && e.target === e.currentTarget && onOpenComplex(t.complex_id as number)
                          : undefined
                      }
                      tabIndex={t.complex_id != null && onOpenComplex ? 0 : undefined}
                      title={t.complex_id != null && onOpenComplex ? (touch ? "누르면 이 단지로 이동" : "두 번 누르면 이 단지로 이동") : undefined}
                      // 마우스를 올린 줄은 바탕색이 바뀐다(모든 줄, 사용자 요청 2026-11-26)
                      className={`flex items-center justify-between gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-[rgba(0,113,227,0.07)] ${
                        t.complex_id != null && onOpenComplex ? "cursor-pointer select-none focus-visible:bg-[rgba(0,113,227,0.1)] focus-visible:outline-none" : ""
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate">{t.complex_name ?? t.dong_name}</span>
                        <span className="block whitespace-nowrap text-[12px] text-[#6e6e73] tabular-nums">
                          {t.deal_date.slice(5).replace("-", ".")}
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
                          {t.complex_name && ` · ${t.dong_name}`}
                        </span>
                      </span>
                      <TradePrice trade={t} muted={!latestSet.has(t)} />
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
