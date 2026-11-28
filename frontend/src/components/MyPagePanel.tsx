"use client";

import { type MouseEvent, useState } from "react";

import AccountDeleteButton from "@/components/AccountDeleteButton";
import WardrobeSection from "@/components/WardrobeSection";
import ConsultSurvey from "@/components/ConsultSurvey";
import { PanelCloseButton } from "@/components/PanelIconButton";
import PanelResizer, { PANEL_WIDTH_CLASS } from "@/components/PanelResizer";
import Presence from "@/components/Presence";
import type { FavoriteItem, FavoriteNewsTrade, HousingType, Me } from "@/lib/api";
import { formatArea, useAreaUnit } from "@/lib/areaUnit";
import { formatKrwExact } from "@/lib/colors";
import { eraseSaved, submitSurvey, useConsultProfile } from "@/lib/consultProfile";
import { summaryOf } from "@/lib/consultSurvey";
import { deleteFavorite, reloadFavorites, useFavorites } from "@/lib/favorites";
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
  // 내 정보(상담 전 설문): 언제든 고치거나 서버 저장을 지울 수 있다(specs/003 6-1)
  const profile = useConsultProfile();
  const [editing, setEditing] = useState(false);
  const [eraseError, setEraseError] = useState<string | null>(null);
  const summary = summaryOf(profile.answers);
  const [error, setError] = useState<string | null>(null);
  // NEW·신고가 거래를 펼쳐 본 즐겨찾기(사용자 요청 2026-11-28: 그 매물을 볼 수 있게)
  const [openNews, setOpenNews] = useState<ReadonlySet<number>>(new Set());
  const toggleNews = (id: number) =>
    setOpenNews((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const complexes = favorites?.items.filter((f) => f.complex_id != null) ?? [];
  const regions = favorites?.items.filter((f) => f.region_code != null) ?? [];

  const open = (f: FavoriteItem) =>
    f.complex_id != null ? onOpenComplex(f.complex_id, f.housing_type) : f.region_code && onOpenRegion(f.region_code, f.name);
  const remove = async (f: FavoriteItem) => setError(await deleteFavorite(f.id));

  const section = (title: string, items: FavoriteItem[]) =>
    items.length > 0 && (
      <section className="overflow-hidden rounded-[14px] bg-white shadow-[0_0_0_0.5px_rgba(0,0,0,0.06)]">
        <h3 className="px-4 pb-1.5 pt-3 text-[13px] font-semibold text-[#6e6e73]">
          {title} <span className="tabular-nums">{items.length}</span>
        </h3>
        <ul className="divide-y divide-[#e5e5ea]">
          {items.map((f) => (
            <li key={f.id}>
              <div className="flex items-center gap-1 pr-2 transition-colors hover:bg-[rgba(0,113,227,0.07)]">
              <button type="button" onClick={() => open(f)} className="min-w-0 flex-1 px-4 py-2.5 text-left">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[15px] font-semibold">{f.name}</span>
                  <NewsBadges f={f} onToggle={() => toggleNews(f.id)} />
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
              {f.news.length > 0 && (
                <button
                  type="button"
                  onClick={() => toggleNews(f.id)}
                  aria-expanded={openNews.has(f.id)}
                  aria-controls={`fav-news-${f.id}`}
                  className="flex h-8 shrink-0 items-center gap-0.5 rounded-full px-2 text-[12px] font-semibold text-[#0066cc] hover:bg-[rgba(0,113,227,0.1)]"
                >
                  거래 {f.news.length}
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className={`transition-transform ${openNews.has(f.id) ? "rotate-180" : ""}`}
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
              )}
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
              </div>
              {openNews.has(f.id) && (
                <ul id={`fav-news-${f.id}`} className="mx-3 mb-2.5 flex flex-col gap-1 rounded-[10px] bg-[rgba(118,118,128,0.08)] p-1">
                  {f.news.map((n, i) => (
                    <li key={i}>
                      <NewsTradeRow n={n} onOpen={onOpenComplex} />
                    </li>
                  ))}
                </ul>
              )}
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
      {editing ? (
        <ConsultSurvey
          initial={{ answers: profile.answers, consent: profile.consent }}
          amountsSavingAvailable={profile.amountsSavingAvailable}
          submitLabel="저장"
          onSubmit={async (a, c) => {
            const msg = await submitSurvey(a, c);
            if (!msg) setEditing(false);
            return msg;
          }}
        />
      ) : (
      <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto overscroll-contain px-4 pb-4 [&>*]:shrink-0">
        <section className="flex flex-col gap-1.5 rounded-[14px] bg-white px-4 py-3 shadow-[0_0_0_0.5px_rgba(0,0,0,0.06)]">
          <span className="flex items-center justify-between">
            <span className="text-[17px] font-semibold">내 정보</span>
            <span className="text-[12px] text-[#6e6e73]">{profile.saved ? "저장됨" : "로그인 중에만"}</span>
          </span>
          <span className="text-[13px] text-[#3a3a3c]">{summary ?? "아직 적지 않았어요."}</span>
          <span className="flex gap-3 text-[13px] font-semibold">
            <button type="button" onClick={() => setEditing(true)} className="text-[#0066cc] hover:underline">
              {summary ? "고치기" : "적기"}
            </button>
            {profile.saved && (
              <button
                type="button"
                onClick={() => void eraseSaved().then(setEraseError)}
                className="text-[#d70015] hover:underline"
              >
                저장 지우기
              </button>
            )}
          </span>
          {eraseError && (
            <span role="alert" className="text-[12px] text-[#c4251b]">
              {eraseError}
            </span>
          )}
        </section>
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
        <WardrobeSection />
        {/* 계정: 맨 아래에 작게(실수로 누르지 않게 두 번 확인) */}
        <div className="mt-2 border-t border-[#e5e5ea] px-1 pt-3">
          <AccountDeleteButton />
        </div>
      </div>
      )}
    </section>
  );
}

/**
 * 즐겨찾기 NEW·신고가 표시(사용자 결정 2026-11-27, 서버 domain/favorite_news).
 * NEW: 최근 하루 안에 올라온 거래가 있음(여러 건이면 수). 신고가: 최근 5주 거래 중 같은 단지·같은 면적의 이전 최고가를 넘은 거래.
 * 픽셀 테마(검은 테두리·블록 그림자): NEW는 라임, 신고가는 오름 표시와 같은 빨강.
 */
function NewsBadges({ f, onToggle }: { f: FavoriteItem; onToggle: () => void }) {
  return (
    <NewsChips isNew={f.new_trades > 0} isHigh={f.new_high} newCount={f.new_trades} onToggle={f.news.length > 0 ? onToggle : undefined} />
  );
}

const CHIP = "flex-none border-[1.5px] border-[#1d1d1f] px-1 text-[10px] font-extrabold leading-[14px] shadow-[2px_2px_0_#2c2c2e]";

/**
 * NEW·신고가 칩. newCount: 즐겨찾기 줄에서는 NEW 거래 수(2건 이상이면 붙임), 거래 한 줄에서는 없음.
 * onToggle(즐겨찾기 줄): 칩을 누르면 단지·지역으로 옮기지 않고 옆 "거래" 목록을 여닫는다(사용자 요청 2026-11-28).
 * 칩은 줄 전체를 여는 단추 안에 있어 따로 초점을 받지 않는다(단추 안 단추 금지). 키보드는 옆 "거래" 단추로 같은 일을 한다
 */
function NewsChips({
  isNew,
  isHigh,
  newCount,
  onToggle,
}: {
  isNew: boolean;
  isHigh: boolean;
  newCount?: number;
  onToggle?: () => void;
}) {
  const tap = onToggle
    ? (e: MouseEvent) => {
        e.stopPropagation(); // 줄을 여는 단추까지 가지 않게
        onToggle();
      }
    : undefined;
  const hint = onToggle ? "\n누르면 거래를 펼쳐요" : "";
  const press = onToggle ? "cursor-pointer active:translate-x-px active:translate-y-px active:shadow-none" : "";
  return (
    <>
      {isNew && (
        <span
          onClick={tap}
          className={`${CHIP} ${press} bg-[#c2ff2e] text-[#1d1d1f]`}
          title={(newCount ? `최근 하루 안에 올라온 거래 ${newCount}건` : "최근 하루 안에 올라온 거래") + hint}
        >
          NEW{newCount && newCount > 1 ? ` ${newCount}` : ""}
        </span>
      )}
      {isHigh && (
        <span
          onClick={tap}
          className={`${CHIP} ${press} bg-[#ff3b30] text-white`}
          title={`최근 5주 거래 중 같은 단지·같은 면적의 앞 거래보다 비싸게 팔렸어요${hint}`}
        >
          신고가
        </span>
      )}
    </>
  );
}

/** NEW·신고가 거래 한 줄: 누르면 그 단지를 지도에서 연다(단지가 없는 단독·다가구는 누를 수 없음) */
function NewsTradeRow({
  n,
  onOpen,
}: {
  n: FavoriteNewsTrade;
  onOpen: (complexId: number, housingType: HousingType | null) => void;
}) {
  const areaUnit = useAreaUnit();
  const body = (
    <>
      <span className="block truncate text-[13px] font-semibold text-[#1d1d1f]">
        {n.complex_name ?? "단독·다가구"}
        {n.area_m2 != null && <span className="font-normal text-[#6e6e73]"> · {formatArea(n.area_m2, areaUnit)}</span>}
        {n.floor != null && <span className="font-normal text-[#6e6e73]"> · {n.floor}층</span>}
      </span>
      <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#3a3a3c]">
        <b className="tabular-nums">{formatKrwExact(n.price_krw)}</b>
        <span className="tabular-nums text-[#6e6e73]">{n.deal_date.replaceAll("-", ".")}</span>
        <NewsChips isNew={n.is_new} isHigh={n.is_high} />
      </span>
    </>
  );
  return n.complex_id != null ? (
    <button
      type="button"
      onClick={() => onOpen(n.complex_id as number, n.housing_type)}
      className="block w-full rounded-[8px] px-2.5 py-1.5 text-left hover:bg-white"
    >
      {body}
    </button>
  ) : (
    <div className="px-2.5 py-1.5">{body}</div>
  );
}
