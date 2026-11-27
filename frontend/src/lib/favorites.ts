"use client";

/**
 * 즐겨찾기 공용 저장소(사용자 결정 2026-11-26). 별표 단추(지역·단지 패널)와 마이페이지가 같은 목록 하나를 본다.
 * 서버가 넣기·지우기마다 새 목록 전체를 돌려주므로, 그 목록으로 바꿔 끼우기만 한다(화면끼리 어긋날 일이 없다).
 * 로그아웃이 확인되면 비운다. undefined = 아직 안 받음, null = 받기 실패.
 */
import { useEffect, useSyncExternalStore } from "react";

import {
  addFavorite,
  ApiError,
  type FavoriteItem,
  type FavoritesResponse,
  type FavoriteTarget,
  fetchFavorites,
  markFavoriteSeen,
  removeFavorite,
} from "@/lib/api";
import { onLoginResult } from "@/lib/loginPopup";
import { isReady, useMe, whenLoggedOut } from "@/lib/session";

let current: FavoritesResponse | null | undefined;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: FavoritesResponse | null | undefined) {
  current = next;
  for (const l of listeners) l();
}

// 로그아웃하면 비우고, 새로 로그인하면(다른 계정일 수 있음) 비운 뒤 다시 받는다 — 앞 계정의 목록이 남지 않게
// 계정이 바뀌면 세대를 올려, 앞 계정으로 보낸 요청의 늦은 응답은 버린다
let generation = 0;
function reset() {
  generation += 1;
  loading = null;
  set(undefined);
}
whenLoggedOut(reset);
if (typeof window !== "undefined") onLoginResult(reset);

function load(): void {
  if (loading) return;
  const gen = generation;
  loading = fetchFavorites()
    .then((r) => {
      if (gen === generation) set(r);
    })
    .catch(() => {
      if (gen === generation) set(null);
    })
    .finally(() => {
      if (gen === generation) loading = null;
    });
}

/** 이 대상의 즐겨찾기(없으면 undefined). 순수 함수 */
export function findFavorite(items: readonly FavoriteItem[], target: FavoriteTarget): FavoriteItem | undefined {
  return "complex_id" in target
    ? items.find((i) => i.complex_id === target.complex_id)
    : items.find((i) => i.region_code === target.region_code);
}

/** 넣기·빼기. 실패하면 서버 안내 문구(예: 100개 한도)를 돌려준다, 성공하면 null */
export async function toggleFavorite(target: FavoriteTarget): Promise<string | null> {
  const gen = generation; // 도중에 계정이 바뀌면 응답(앞 계정 목록)을 버린다
  try {
    const found = current ? findFavorite(current.items, target) : undefined;
    const next = found ? await removeFavorite(found.id) : await addFavorite(target);
    if (gen === generation) set(next);
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.message : "즐겨찾기를 바꾸지 못했습니다";
  }
}

export async function deleteFavorite(id: number): Promise<string | null> {
  const gen = generation;
  try {
    const next = await removeFavorite(id);
    if (gen === generation) set(next);
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.message : "즐겨찾기를 지우지 못했습니다";
  }
}

/** 새 거래·신고가가 있는 즐겨찾기가 하나라도 있는지(계정 메뉴 표시). 순수 함수 */
export function hasFavoriteNews(items: readonly FavoriteItem[] | undefined): boolean {
  return !!items?.some((i) => i.new_trades > 0);
}

/** 즐겨찾기를 열었을 때 "봤음"으로(새 거래 표시가 사라짐). 표시할 것이 없으면 요청하지 않는다. 실패해도 조용히(다음에 다시) */
export async function markSeen(item: FavoriteItem): Promise<void> {
  if (item.new_trades === 0) return;
  const gen = generation;
  try {
    const next = await markFavoriteSeen(item.id);
    if (gen === generation) set(next);
  } catch {
    // 표시가 남을 뿐이라 알리지 않는다
  }
}

/** 받기에 실패했을 때(null) 다시 받기(마이페이지 "다시 시도") */
export function reloadFavorites(): void {
  set(undefined); // 비우면 useFavorites가 다시 받는다
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 즐겨찾기 목록. 로그인·첫 동의를 마쳤으면 처음 쓸 때 받아 온다(로그인 전에는 undefined) */
export function useFavorites(): FavoritesResponse | null | undefined {
  const me = useMe();
  const ready = isReady(me);
  const value = useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined,
  );
  // 비어 있으면(처음·로그인 직후) 받아 온다
  useEffect(() => {
    if (ready && value === undefined) load();
  }, [ready, value]);
  return ready ? value : undefined;
}
