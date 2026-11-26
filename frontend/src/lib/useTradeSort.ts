"use client";

import { useSyncExternalStore } from "react";

import { getSortPref, SERVER_SORT_PREF, setSortPref, subscribeSortPref } from "@/lib/tradeSort";

/** 지역·단지 패널이 함께 쓰는 거래 정렬(브라우저에 기억, lib/tradeSort) */
export function useTradeSort() {
  const pref = useSyncExternalStore(subscribeSortPref, getSortPref, () => SERVER_SORT_PREF);
  return { sortKey: pref.key, sortDir: pref.dir, setSort: setSortPref };
}
