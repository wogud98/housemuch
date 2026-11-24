"use client";

/**
 * 로그인 상태 공용 저장소(ADR-0006). 상단 계정 메뉴·상담·살 수 있는 곳·지도 설정이 같은 값을 본다.
 * undefined = 아직 확인 중, null = 확인 실패(로그인 안 한 것으로 다룸).
 * 서버가 "로그인 안 됨"이라고 분명히 답했을 때만 이 브라우저에 남긴 개인 입력(살 수 있는 곳)을 지운다.
 * 확인 요청이 잠깐 실패하면(네트워크·서버 재시작) 앞서 알던 상태를 그대로 두고 아무것도 지우지 않는다.
 */
import { useSyncExternalStore } from "react";

import { fetchMe, type Me } from "@/lib/api";

let current: Me | null | undefined;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();
const onLogout = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function refreshMe(): Promise<void> {
  pending ??= fetchMe()
    .then((m) => {
      current = m;
      if (!m.logged_in) for (const f of onLogout) f();
    })
    .catch(() => {
      current ??= null; // 처음 확인이 실패하면 로그인 안 한 것으로, 이미 알던 상태는 유지
    })
    .finally(() => {
      pending = null;
      emit();
    });
  return pending;
}

/** 로그인하고 첫 동의까지 마쳤는가(로그인 기능을 쓸 수 있는가) */
export function isReady(me: Me | null | undefined): boolean {
  return !!me?.logged_in && !me.needs_consent;
}

/** 로그아웃 상태로 확인될 때마다 부른다(개인 입력 지우기 등). 해제 함수를 돌려준다 */
export function whenLoggedOut(f: () => void): () => void {
  onLogout.add(f);
  return () => onLogout.delete(f);
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  if (current === undefined && !pending) void refreshMe();
  return () => listeners.delete(l);
}

export function useMe(): Me | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined,
  );
}
