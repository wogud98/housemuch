"use client";

import { useEffect, useState } from "react";

import Presence from "@/components/Presence";
import type { FavoriteTarget } from "@/lib/api";
import { findFavorite, toggleFavorite, useFavorites } from "@/lib/favorites";
import { isReady, useMe } from "@/lib/session";

/**
 * 지역·단지 패널 머리의 별표(즐겨찾기 넣기·빼기, 사용자 결정 2026-11-26). 목록은 lib/favorites 한 곳이 가진다.
 * 로그인 전이면 onLocked(로그인 안내). 실패하면(예: 100개 한도) 단추 아래에 서버 안내를 3초 보여 준다.
 */
export default function FavoriteButton({ target, onLocked }: { target: FavoriteTarget; onLocked?: () => void }) {
  const me = useMe();
  const favorites = useFavorites();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = !!favorites && !!findFavorite(favorites.items, target);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 3000);
    return () => window.clearTimeout(t);
  }, [error]);

  return (
    <span className="relative">
      <button
        type="button"
        aria-pressed={on}
        disabled={busy}
        onClick={async () => {
          if (!isReady(me)) {
            onLocked?.();
            return;
          }
          setBusy(true);
          setError(await toggleFavorite(target));
          setBusy(false);
        }}
        aria-label="즐겨찾기" // 켜짐 여부는 aria-pressed가 알린다(이름까지 바꾸면 화면 낭독기에서 뒤집혀 들림)
        title={on ? "즐겨찾기에서 빼기 · 마이페이지에서 모아 보기" : "즐겨찾기에 넣기 · 마이페이지에서 모아 보기"}
        className={`grid size-[30px] shrink-0 place-items-center rounded-full bg-[rgba(118,118,128,0.14)] transition-colors disabled:opacity-60 ${
          on ? "text-[#ff9f0a]" : "text-[#6e6e73] hover:text-[#1d1d1f]"
        }`}
      >
        {/* Lucide star(ISC): 켜지면 채움 */}
        <svg width="15" height="15" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" aria-hidden="true">
          <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
        </svg>
      </button>
      <Presence
        value={error}
        render={(msg, cls) => (
          <span role="status" className={`${cls} absolute right-0 top-[calc(100%+6px)] z-10 w-56 rounded-lg bg-[#1d1d1f] px-2.5 py-1.5 text-[12px] leading-snug text-white shadow-lg`}>
            {msg}
          </span>
        )}
      />
    </span>
  );
}
