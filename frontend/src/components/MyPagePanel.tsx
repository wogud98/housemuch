"use client";

import { useState } from "react";

import AccountDeleteButton from "@/components/AccountDeleteButton";
import FavoriteNews from "@/components/FavoriteNews";
import { PanelCloseButton } from "@/components/PanelIconButton";
import PanelResizer, { PANEL_WIDTH_CLASS } from "@/components/PanelResizer";
import Presence from "@/components/Presence";
import type { FavoriteItem, HousingType, Me } from "@/lib/api";
import { formatKrwExact } from "@/lib/colors";
import { deleteFavorite, markSeen, reloadFavorites, useFavorites } from "@/lib/favorites";
import { LEVEL_LABEL } from "@/lib/levels";

/**
 * 마이페이지(사용자 결정 2026-11-26: 페이지 이동 없이 오른쪽 패널). 계정 정보와 즐겨찾기 목록, 맨 아래 탈퇴(2026-11-27).
 * 즐겨찾기를 누르면 그 단지·지역으로 이동한다(되돌아가기 "‹ 이전"으로 이 패널에 돌아옴, KoreaMap).
 * 목록은 lib/favorites 한 곳에서 받는다(별표 단추와 같은 목록).
 */
export default function MyPagePanel({
  me,
  onClose,
  onOpenComplex,
  onOpenRegion,
}: {
  me: Me;
  onClose: () => void;
  onOpenComplex: (complexId: number, housingType: HousingType | null) => void;
  onOpenRegion: (code: string, name: string) => void;
}) {
  const favorites = useFavorites();
  const [error, setError] = useState<string | null>(null);
  const complexes = favorites?.items.filter((f) => f.complex_id != null) ?? [];
  const regions = favorites?.items.filter((f) => f.region_code != null) ?? [];

  // 열면 "봤음"으로(새 거래·신고가 표시가 사라짐)
  const open = (f: FavoriteItem) => {
    void markSeen(f);
    if (f.complex_id != null) onOpenComplex(f.complex_id, f.housing_type);
    else if (f.region_code) onOpenRegion(f.region_code, f.name);
  };
  const remove = async (f: FavoriteItem) => setError(await deleteFavorite(f.id));

  const section = (title: string, items: FavoriteItem[]) =>
    items.length > 0 && (
      <section className="overflow-hidden rounded-[14px] bg-white shadow-[0_0_0_0.5px_rgba(0,0,0,0.06)]">
        <h3 className="px-4 pb-1.5 pt-3 text-[13px] font-semibold text-[#6e6e73]">
          {title} <span className="tabular-nums">{items.length}</span>
        </h3>
        <ul className="divide-y divide-[#e5e5ea]">
          {items.map((f) => (
            <li key={f.id} className="flex items-center gap-2 pr-2 transition-colors hover:bg-[rgba(0,113,227,0.07)]">
              <button type="button" onClick={() => open(f)} className="min-w-0 flex-1 px-4 py-2.5 text-left">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[15px] font-semibold">{f.name}</span>
                  <FavoriteNews newTrades={f.new_trades} newHighs={f.new_highs} />
                </span>
                <span className="block truncate text-[12px] text-[#6e6e73]">
                  {f.level ? `${LEVEL_LABEL[f.level]} · ` : ""}
                  {f.place}
                </span>
                {f.last_price_krw != null && f.last_deal_date && (
                  <span className="mt-0.5 block text-[12px] text-[#3a3a3c]">
                    최근 거래 <b className="tabular-nums">{formatKrwExact(f.last_price_krw)}</b> · {f.last_deal_date.replaceAll("-", ".")}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => void remove(f)}
                aria-label={`${f.name} 즐겨찾기에서 빼기`}
                className="grid size-8 shrink-0 place-items-center rounded-full text-[#8e8e93] hover:bg-[rgba(118,118,128,0.12)] hover:text-[#1d1d1f]"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <section
      aria-label="마이페이지"
      data-map-cover // 지역에 맞춰 이동할 때 이 패널을 피한다(KoreaMap fitRegion)
      className={`hm-sheet relative flex max-h-[60dvh] w-full flex-col overflow-hidden sm:max-h-[calc(100dvh-var(--hm-top,1rem)-5.5rem)] ${PANEL_WIDTH_CLASS}`}
    >
      <PanelResizer />
      <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0">
          <h2 className="truncate text-[26px] font-bold leading-tight tracking-[-0.03em]">마이페이지</h2>
          <p className="mt-0.5 truncate text-[13px] text-[#6e6e73]">
            {me.nickname} · {me.provider === "kakao" ? "카카오" : "Google"} 계정
          </p>
        </div>
        <PanelCloseButton onClick={onClose} />
      </header>
      <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto overscroll-contain px-4 pb-4 [&>*]:shrink-0">
        <div className="flex items-baseline justify-between px-1">
          <span className="text-[17px] font-semibold">즐겨찾기</span>
          {favorites && (
            <span className="text-[12px] tabular-nums text-[#6e6e73]">
              {favorites.items.length} / {favorites.limit}
            </span>
          )}
        </div>
        <Presence value={error} render={(msg, cls) => <p role="alert" className={`${cls} px-1 text-[13px] text-[#c4251b]`}>{msg}</p>} />
        {favorites === undefined && <p className="px-1 text-sm text-[#6e6e73]">불러오는 중입니다…</p>}
        {favorites === null && (
          <p className="flex items-center gap-2 px-1 text-sm text-[#c4251b]">
            즐겨찾기를 불러오지 못했습니다.
            <button type="button" onClick={reloadFavorites} className="font-semibold text-[#0066cc] hover:underline">
              다시 시도
            </button>
          </p>
        )}
        {favorites && favorites.items.length === 0 && (
          <p className="rounded-[14px] bg-white px-4 py-5 text-center text-[14px] leading-relaxed text-[#6e6e73] shadow-[0_0_0_0.5px_rgba(0,0,0,0.06)]">
            아직 즐겨찾기가 없어요.
            <br />
            지역·단지 패널 위쪽의 ☆를 누르면 여기에 모입니다.
          </p>
        )}
        {section("단지", complexes)}
        {section("지역", regions)}
        {/* 계정: 맨 아래에 작게(실수로 누르지 않게 두 번 확인) */}
        <div className="mt-2 border-t border-[#e5e5ea] px-1 pt-3">
          <AccountDeleteButton />
        </div>
      </div>
    </section>
  );
}
