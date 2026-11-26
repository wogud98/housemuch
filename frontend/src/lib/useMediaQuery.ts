"use client";

import { useSyncExternalStore } from "react";

/** CSS 미디어 쿼리가 맞는지(창 크기가 바뀌면 다시 그림). 서버 그리기에서는 false */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
