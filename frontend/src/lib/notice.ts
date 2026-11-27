"use client";

/**
 * 화면 위쪽 짧은 알림(로그인·로그아웃·탈퇴·동의 결과) 공용 저장소. 그리는 곳은 하나(AuthMenu)이고,
 * 알리는 곳은 여럿(계정 메뉴, 마이페이지의 탈퇴 단추, 동의 카드)이라 여기서 값을 갖는다. 4초 뒤 저절로 사라진다.
 */
import { useSyncExternalStore } from "react";

const SHOW_MS = 4000;
let current: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function showNotice(message: string): void {
  current = message;
  clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    emit();
  }, SHOW_MS);
  emit();
}

/** 지금 알림(없으면 null) */
export const currentNotice = (): string | null => current;

export function useNotice(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    currentNotice,
    () => null,
  );
}
