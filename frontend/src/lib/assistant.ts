/**
 * 상담 도우미 "재리"(사용자 결정 2026-11-24): 옛 Office 도우미처럼 지도 구석에 앉아 있다가 말을 걸고,
 * 상담 단계마다 다른 그림으로 지금 하는 일을 보여 준다. 상담을 한동안 안 쓰면 잠든다(누르면 깸).
 * 그림: public/assistant/*.webp (AI 이미지 생성 도구로 만든 그림, 바탕을 지워 씀)
 */
import { useSyncExternalStore } from "react";

import type { ChatReply, ChatStage } from "@/lib/api";

export type JaeriPose = "wave" | "sit" | "think" | "desk" | "read" | "paper" | "sleep";

export const POSE_ALT: Record<JaeriPose, string> = {
  wave: "손을 흔드는 재리",
  sit: "앉아서 바라보는 재리",
  think: "고개를 갸웃하며 생각하는 재리",
  desk: "책상에서 메모하는 재리",
  read: "안경을 쓰고 책을 읽는 재리",
  paper: "종이를 들어 보이는 재리",
  sleep: "잠든 재리",
};

export const poseSrc = (p: JaeriPose) => `/assistant/${p}.webp`;

/** 서버가 알려 주는 진행 단계 → 그림(아직 단계가 안 왔으면 생각하는 그림) */
export function poseForStage(stage: ChatStage | null): JaeriPose {
  if (stage === "calc" || stage === "write") return "desk";
  if (stage === "retrieve") return "read";
  return "think";
}

/** 답변 종류 → 답변 옆 그림 */
export function poseForReply(kind: ChatReply["kind"]): JaeriPose {
  if (kind === "answer") return "paper";
  if (kind === "ask") return "sit";
  return "think";
}

/** 재리를 누르지 않고 상담도 쓰지 않은 채 이만큼 지나면 잠든다(지도를 쓰는 중이어도, 로그인 여부와 상관없이) */
export const SLEEP_AFTER_MS = 2 * 60_000;

/** 지도 단추 줄의 재리 그림: 로그인 전엔 늘 잠(사용자 결정 2026-11-24, 누르면 로그인 안내) /
 * 오래 안 건드렸거나 오늘 질문을 다 썼으면 잠 / 그 밖엔 앉아 있기 */
export function assistantPose(s: { loggedIn: boolean; remaining: number | null; idleMs: number }): JaeriPose {
  if (!s.loggedIn) return "sleep";
  if (s.idleMs >= SLEEP_AFTER_MS) return "sleep";
  if (s.remaining === 0) return "sleep";
  return "sit";
}

// 상담 활동(질문 보냄·패널 열기·재리 누르기) 시각과 오늘 남은 질문 수. 상담 패널과 도우미가 함께 본다
// unread: 상담 답이 왔는데 아직 상담 패널을 안 봄(재리 위 빨간 느낌표, 사용자 요청 2026-11-24)
// working: 상담 답을 만드는 중(재리 위 말줄임 표시와 단계 그림, 사용자 요청 2026-11-24)
// hasHistory: 상담 창에 이번 대화가 있는지(재리를 누르면 도움 창 대신 바로 상담 창으로, 사용자 결정 2026-11-27)
let state = {
  lastActivity: Date.now(),
  remaining: null as number | null,
  unread: false,
  working: false,
  stage: null as ChatStage | null,
  hasHistory: false,
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function markChatActivity(): void {
  state = { ...state, lastActivity: Date.now() };
  emit();
}

/** 질문 수가 다시 채워지는 때: 한국 시간 3시간 구간(00·03·06…시)의 다음 시작(서버 domain/quota.window_reset과 같다) */
export function nextQuotaReset(now: Date = new Date(), hours = 3): Date {
  const KST = 9 * 3600_000;
  const span = hours * 3600_000;
  return new Date(Math.floor((now.getTime() + KST) / span) * span + span - KST);
}

/** "15:00"(한국 시간) */
export function formatHm(d: Date): string {
  return d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" });
}

let refillTimer: number | undefined;

export function setChatRemaining(remaining: number | null): void {
  // 다 썼으면 다음 구간 시작에 저절로 풀어 준다(재리가 깨어나고, 다음 답에서 정확한 남은 수를 받음)
  if (typeof window !== "undefined") {
    window.clearTimeout(refillTimer);
    if (remaining === 0) {
      refillTimer = window.setTimeout(() => setChatRemaining(null), nextQuotaReset().getTime() - Date.now() + 1000);
    }
  }
  if (state.remaining === remaining) return;
  state = { ...state, remaining };
  emit();
}

/** 상담 답을 만드는 중인지·지금 단계(상담 패널이 알려 준다) */
export function setChatWorking(working: boolean, stage: ChatStage | null): void {
  if (state.working === working && state.stage === stage) return;
  state = { ...state, working, stage, lastActivity: Date.now() };
  emit();
}

/** 상담 창에 대화가 있는지(상담 창이 알려 준다. 대화는 서버에 저장하지 않고 이 화면에만 있다) */
export function setChatHasHistory(hasHistory: boolean): void {
  if (state.hasHistory === hasHistory) return;
  state = { ...state, hasHistory };
  emit();
}

/** 상담 답이 도착했다(패널이 열려 있으면 재리가 바로 읽음 처리) */
export function markReplyArrived(): void {
  state = { ...state, unread: true, lastActivity: Date.now() };
  emit();
}

export function clearUnreadReply(): void {
  if (!state.unread) return;
  state = { ...state, unread: false };
  emit();
}

// 서버에서 그리는 첫 화면은 늘 "깨어 있음"(서버 프로그램이 켜진 시각을 활동 시각으로 쓰면 첫 화면이 잠든 그림이 되어
// 브라우저 화면과 어긋난다). 브라우저에서 화면이 뜬 뒤 실제 시각으로 맞춘다
const SERVER_STATE: typeof state = { lastActivity: 0, remaining: null, unread: false, working: false, stage: null, hasHistory: false };

export function useChatActivity(): typeof state {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER_STATE,
  );
}


/**
 * 창 크기에 따른 재리 크기 배율(사용자 요청 2026-11-26). 1280×800 창이 1배.
 * 가로·세로 중 더 좁은 쪽 기준으로, 작은 창에서도 알아볼 수 있게 0.75배, 큰 모니터에서도 지도를 가리지 않게 1.6배까지만.
 * (처음 1440×900 기준·0.85~1.35배는 변화가 작아 크기가 안 바뀌는 것처럼 보였다)
 */
export function jaeriScale(width: number, height: number): number {
  const k = Math.min(width / 1280, height / 800);
  return Math.round(Math.min(1.6, Math.max(0.75, k)) * 100) / 100;
}
