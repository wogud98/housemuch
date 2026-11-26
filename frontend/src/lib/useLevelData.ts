"use client";

import { useEffect, useRef, useState } from "react";

import type { RegionLevel } from "@/lib/api";

export const ALL_LEVELS: readonly RegionLevel[] = ["sido", "sigungu", "dong"];
export type ByLevel<T> = Partial<Record<RegionLevel, T>>;

/** 조건을 이만큼까지 기억한다(예산 입력을 여러 번 바꿔도 메모리가 끝없이 늘지 않게) */
const MAX_KEYS = 12;

export type Store<T> = { order: string[]; data: Record<string, ByLevel<T>>; error: Record<string, string> };

/** 받은 한 단계를 기억에 넣는다(순수 함수). 최근에 쓴 조건이 앞으로 오고, MAX_KEYS를 넘은 오래된 조건은 버린다 */
export function storeWith<T>(s: Store<T>, key: string, level: RegionLevel, value: T, max = MAX_KEYS): Store<T> {
  const order = [key, ...s.order.filter((k) => k !== key)];
  const data = { ...s.data, [key]: { ...s.data[key], [level]: value } };
  for (const k of order.slice(max)) delete data[k];
  const error = { ...s.error };
  delete error[key];
  return { order: order.slice(0, max), data, error };
}

/**
 * 조건(key)이 정해지면 세 단계(시·도·시·군·구·읍·면·동) 데이터를 한꺼번에 받아 둔다(2026-11-26).
 *
 * 왜: 지도는 확대 단계 경계를 넘는 순간 새 단계 레이어를 바로 그린다. 예전엔 확대가 끝난 뒤에야 그 단계 시세를
 * 받기 시작해서, 받는 동안 색 없는 지도 원본이 비쳤다가 번쩍 칠해졌다. 미리 받아 두면 경계를 넘을 때 색이 이미 있다.
 *
 * key가 같으면 다시 받지 않는다(조건별로 기억). key가 null이면 아무것도 받지 않고 빈 값을 준다.
 * fetchOne은 지금 key의 조건으로 한 단계를 받는 함수다(key에 조건이 다 들어 있어야 한다).
 */
export function useLevelData<T>(
  key: string | null,
  fetchOne: (level: RegionLevel, signal: AbortSignal) => Promise<T>,
  errorMessage: string,
): { data: ByLevel<T>; error: string | null } {
  const [store, setStore] = useState<Store<T>>({ order: [], data: {}, error: {} });
  const fetchRef = useRef(fetchOne);
  const storeRef = useRef(store);
  useEffect(() => {
    fetchRef.current = fetchOne;
    storeRef.current = store;
  });

  // key가 바뀔 때만 돈다: 받아 둔 단계는 건너뛰고 남은 단계만 받는다(받는 도중 다른 단계가 도착해도 끊지 않음)
  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    const have = storeRef.current.data[key] ?? {};
    for (const lv of ALL_LEVELS) {
      if (have[lv] !== undefined) continue;
      fetchRef
        .current(lv, controller.signal)
        .then((value) => setStore((s) => storeWith(s, key, lv, value)))
        .catch((e: unknown) => {
          if (controller.signal.aborted) return;
          const message = e instanceof Error ? e.message : errorMessage;
          setStore((s) => ({ ...s, error: { ...s.error, [key]: message } }));
        });
    }
    return () => controller.abort();
  }, [key, errorMessage]);

  return { data: (key ? store.data[key] : undefined) ?? EMPTY, error: key ? (store.error[key] ?? null) : null };
}

const EMPTY = {};
