/**
 * 새로고침 없는 로그인(사용자 요청 2026-11-24): Google·카카오 로그인을 작은 팝업에서 하고, 끝나면 완료 페이지(/auth/done)가
 * 원래 창에 결과를 알린다. 지도 위치·선택·상담창이 그대로 남는다.
 * - 결과 전달은 BroadcastChannel(같은 사이트 탭끼리)과 postMessage(창 연결) 둘 다. Google 화면의 보안 설정이 팝업과 원래 창의
 *   연결을 끊을 수 있어서 연결이 없어도 닿는 채널을 함께 쓴다. 같은 결과가 두 번 와도 id로 한 번만 처리한다.
 * - 팝업이 막히면 지금처럼 페이지 이동으로 로그인한다(완료 페이지가 지도 화면으로 돌려보냄).
 */
import { loginUrl } from "@/lib/api";

export type Provider = "google" | "kakao";
export const LOGIN_CHANNEL = "hm-login";

export interface LoginMessage {
  type: "hm-login";
  result: string; // ok | consent | failed | cancelled | unavailable
  id: string;
}

export function isLoginMessage(v: unknown): v is LoginMessage {
  if (typeof v !== "object" || v === null) return false;
  const m = v as Record<string, unknown>;
  return m.type === "hm-login" && typeof m.result === "string" && typeof m.id === "string";
}

/** 팝업으로 로그인을 시작한다. 팝업이 막혀 페이지 이동으로 넘어갔으면 false */
export function startLogin(provider: Provider): boolean {
  const w = 480;
  const h = 640;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
  const popup = window.open(loginUrl(provider, { popup: true }), "hm-login", `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
  if (!popup) {
    window.location.href = loginUrl(provider);
    return false;
  }
  popup.focus();
  return true;
}

/** 로그인 결과를 받는다(팝업 완료 페이지에서). 해제 함수를 돌려준다 */
export function onLoginResult(cb: (result: string) => void): () => void {
  const seen = new Set<string>();
  const handle = (data: unknown) => {
    if (!isLoginMessage(data) || seen.has(data.id)) return;
    seen.add(data.id);
    cb(data.result);
  };
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(LOGIN_CHANNEL) : null;
  const onChannel = (e: MessageEvent) => handle(e.data);
  const onMessage = (e: MessageEvent) => {
    if (e.origin === window.location.origin) handle(e.data);
  };
  channel?.addEventListener("message", onChannel);
  window.addEventListener("message", onMessage);
  return () => {
    channel?.removeEventListener("message", onChannel);
    channel?.close();
    window.removeEventListener("message", onMessage);
  };
}
