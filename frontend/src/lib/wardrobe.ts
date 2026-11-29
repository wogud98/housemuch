"use client";

/**
 * 재리 옷장 공용 저장소(specs/002): 재리(쓴 모자)·마이페이지 옷장·보물상자가 같은 값 하나를 본다.
 * 서버가 바꿀 때마다 옷장 전체를 돌려주므로 그것으로 바꿔 끼운다. 로그아웃이 확인되면 비운다(기본 재리).
 * undefined = 아직 안 받음, null = 받기 실패.
 */
import { useEffect, useSyncExternalStore } from "react";

import {
  ApiError,
  type ChestResult,
  claimWelcomeRequest,
  fetchWardrobe,
  openChestRequest,
  putEquipped,
  type Wardrobe,
} from "@/lib/api";
import { byTier } from "@/lib/hatOrder";
import { onLoginResult } from "@/lib/loginPopup";
import { isReady, useMe, whenLoggedOut } from "@/lib/session";

let current: Wardrobe | null | undefined;
let loading: Promise<void> | null = null;
let generation = 0; // 계정이 바뀌면 올려 앞 계정 요청의 늦은 응답을 버린다
const listeners = new Set<() => void>();

// 받은 옷장은 여기서 한 번만 등급 순으로 늘어놓는다(재리 옆 모자 고르기·마이페이지 옷장이 같은 순서)
function set(next: Wardrobe | null | undefined) {
  current = next ? { ...next, hats: byTier(next.hats) } : next;
  for (const l of listeners) l();
}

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
  loading = fetchWardrobe()
    .then((w) => {
      if (gen === generation) set(w);
    })
    .catch(() => {
      if (gen === generation) set(null);
    })
    .finally(() => {
      if (gen === generation) loading = null;
    });
}

async function change(run: () => Promise<ChestResult>): Promise<ChestResult | string> {
  const gen = generation;
  try {
    const r = await run();
    if (gen === generation) set(r.wardrobe);
    return r;
  } catch (e) {
    return e instanceof ApiError ? e.message : "잠시 뒤 다시 해 주세요.";
  }
}

/** 상자 열기(무엇이 나올지 서버가 정함). 실패하면 안내 문구(오늘 다 엶·10분 대기 등) */
export const openChest = () => change(openChestRequest);
/** 첫 로그인 보상(수박) 받기 */
export const claimWelcome = () => change(claimWelcomeRequest);

/** 모자 쓰기(null = 벗기). 실패하면 안내 문구 */
export async function equipHat(key: string | null): Promise<string | null> {
  const gen = generation;
  try {
    const w = await putEquipped(key);
    if (gen === generation) set(w);
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.message : "모자를 바꾸지 못했어요.";
  }
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 내 옷장. 로그인·첫 동의를 마쳤으면 처음 쓸 때 받는다 */
export function useWardrobe(): Wardrobe | null | undefined {
  const me = useMe();
  const ready = isReady(me);
  const value = useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined,
  );
  useEffect(() => {
    if (ready && value === undefined) load();
  }, [ready, value]);
  return ready ? value : undefined;
}

/** 지금 쓴 모자(로그인 전·안 받음·모자 없음 = null → 기본 재리) */
export function useEquippedHat(): string | null {
  return useWardrobe()?.equipped ?? null;
}
