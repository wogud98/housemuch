"use client";

import { useEffect, useState } from "react";

import TrendChart from "@/components/TrendChart";
import { fetchRegionDetail, type HousingType, type RegionDetail } from "@/lib/api";
import { formatKrw, perPyeong } from "@/lib/colors";
import { monthLabel } from "@/lib/trend";

/**
 * 지역을 누르면 뜨는 상세 패널: 대표 시세, 월별 추이, 최고·최저, 최근 거래.
 * 데스크톱은 오른쪽, 휴대폰은 아래에서 올라온다.
 */
export default function RegionPanel({
  code,
  housingType,
  onClose,
}: {
  code: string;
  housingType: HousingType;
  onClose: () => void;
}) {
  // 결과를 요청 키와 함께 둔다. 키가 지금 요청과 다르면(다른 지역을 눌렀거나 유형을 바꿈) "불러오는 중"으로 본다.
  // 이렇게 하면 effect 안에서 state를 미리 비울 필요가 없다(응답이 왔을 때만 바꾼다).
  const key = `${code}:${housingType}`;
  const [result, setResult] = useState<{ key: string; detail?: RegionDetail; error?: string } | null>(null);
  const detail = result?.key === key ? (result.detail ?? null) : null;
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

  const perM2 = detail?.metric === "median_per_m2";
  // ㎡당 가격은 사람들이 익숙한 평당으로 보여 준다
  const show = (v: number) => formatKrw(perM2 ? perPyeong(v) : v);

  return (
    <section
      aria-label="지역 상세"
      className="flex max-h-[60dvh] w-full flex-col overflow-hidden rounded-xl bg-white/97 text-neutral-900 shadow-lg ring-1 ring-black/5 sm:max-h-[calc(100dvh-6rem)] sm:w-96"
    >
      <header className="flex items-start justify-between gap-3 border-b border-neutral-100 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">{detail?.name ?? "불러오는 중"}</h2>
          {detail && <p className="truncate text-xs text-neutral-500">{detail.full_name}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-m-1 rounded p-1 text-neutral-500 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-orange-500"
          aria-label="닫기"
        >
          ✕
        </button>
      </header>

      <div className="flex flex-col gap-4 overflow-y-auto px-4 py-3">
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {!detail && !error && <p className="text-sm text-neutral-500">시세를 불러오는 중입니다…</p>}

        {detail && (
          <>
            {detail.latest?.value != null ? (
              <div>
                <p className="text-xs text-neutral-500">
                  {perM2 ? "평당 중위가" : "거래가 중위값"} · {monthLabel(detail.latest.base_ym, true)} 기준 최근{" "}
                  {detail.latest.period_months}개월 {detail.latest.n.toLocaleString("ko-KR")}건
                </p>
                <p className="text-2xl font-semibold tabular-nums">{show(detail.latest.value)}</p>
                {detail.min_price_krw != null && detail.max_price_krw != null && (
                  <p className="text-xs tabular-nums text-neutral-600">
                    거래가 {formatKrw(detail.min_price_krw)} ~ {formatKrw(detail.max_price_krw)}
                  </p>
                )}
                {detail.high_dispersion && (
                  <p className="mt-1 text-xs text-orange-700">
                    이 지역은 거래 가격 차이가 큽니다. 대표값만으로 판단하지 마세요.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-neutral-600">거래가 적어 대표 시세를 계산하지 않았습니다.</p>
            )}

            {detail.trend.length > 1 && (
              <TrendChart
                title={`월별 ${perM2 ? "평당 중위가" : "거래가 중위값"}`}
                points={detail.trend.map((p, i) => ({ label: monthLabel(p.base_ym, i === 0), value: p.value }))}
                format={show}
              />
            )}

            <div>
              <h3 className="text-xs font-medium text-neutral-700">최근 거래</h3>
              {detail.recent_trades.length === 0 ? (
                <p className="mt-1 text-xs text-neutral-500">최근 거래가 없습니다.</p>
              ) : (
                <ul className="mt-1 divide-y divide-neutral-100 text-xs">
                  {detail.recent_trades.map((t, i) => (
                    <li key={`${t.deal_date}-${i}`} className="flex items-baseline justify-between gap-3 py-1.5">
                      <span className="min-w-0">
                        <span className="block truncate">{t.complex_name ?? t.dong_name}</span>
                        <span className="text-neutral-500 tabular-nums">
                          {t.deal_date.slice(5).replace("-", ".")}
                          {t.area_m2 != null && ` · ${Math.round(t.area_m2)}㎡`}
                          {t.floor != null && ` · ${t.floor}층`}
                          {t.complex_name && ` · ${t.dong_name}`}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">{formatKrw(t.price_krw)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <p className="text-[11px] text-neutral-500">해제된 거래는 뺐습니다 · {detail.source}</p>
          </>
        )}
      </div>
    </section>
  );
}
