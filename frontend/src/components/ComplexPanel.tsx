"use client";

import { useEffect, useState } from "react";

import { type ComplexDetail, fetchComplexDetail } from "@/lib/api";
import { formatKrw, perPyeong } from "@/lib/colors";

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
      className="flex max-h-[60dvh] w-full flex-col overflow-hidden rounded-xl bg-white/97 text-neutral-900 shadow-lg ring-1 ring-black/5 sm:max-h-[calc(100dvh-6rem)] sm:w-96"
    >
      <header className="flex items-start justify-between gap-3 border-b border-neutral-100 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">{detail?.name ?? "불러오는 중"}</h2>
          {detail && (
            <p className="truncate text-xs text-neutral-500">
              {TYPE_LABEL[detail.housing_type]}
              {detail.build_year && ` · ${detail.build_year}년`} · {detail.address}
            </p>
          )}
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
        {!detail && !error && <p className="text-sm text-neutral-500">불러오는 중입니다…</p>}
        {detail && (
          <>
            {detail.median_per_m2 != null && (
              <div>
                <p className="text-xs text-neutral-500">최근 12개월 거래 {detail.n}건 평당 중위가</p>
                <p className="text-2xl font-semibold tabular-nums">{formatKrw(perPyeong(detail.median_per_m2))}</p>
              </div>
            )}
            <div>
              <h3 className="text-xs font-medium text-neutral-700">거래 내역</h3>
              {detail.trades.length === 0 ? (
                <p className="mt-1 text-xs text-neutral-500">거래가 없습니다.</p>
              ) : (
                <ul className="mt-1 divide-y divide-neutral-100 text-xs">
                  {detail.trades.map((t, i) => (
                    <li key={`${t.deal_date}-${i}`} className="flex items-baseline justify-between gap-3 py-1.5 tabular-nums">
                      <span className="text-neutral-600">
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
              className="self-start text-xs text-orange-700 underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              이 동네 시세 보기
            </button>
            <p className="text-[11px] text-neutral-500">해제된 거래는 뺐습니다 · {detail.source}</p>
          </>
        )}
      </div>
    </section>
  );
}
