"use client";

import { useEffect, useRef, useState } from "react";

import { LOGIN_CHANNEL, type LoginMessage } from "@/lib/loginPopup";

/**
 * 로그인 완료 페이지(서버가 Google·카카오 로그인 뒤 보내는 곳). 팝업이면 원래 창에 결과를 알리고 닫는다.
 * 팝업이 아니면(팝업이 막혀 페이지 이동으로 로그인) 지도 화면으로 돌려보낸다.
 */
export default function AuthDonePage() {
  const [stuck, setStuck] = useState(false);

  const sent = useRef(false); // 개발 모드의 이중 실행에도 한 번만 알린다
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const params = new URLSearchParams(window.location.search);
    const result = params.get("login") ?? "failed";
    // 서버가 붙여 준 popup=1이 기준(다른 사이트를 거치면 창 이름·연결이 지워질 수 있어서)
    const isPopup = params.get("popup") === "1" || !!window.opener;
    if (!isPopup) {
      window.location.replace(`/?login=${encodeURIComponent(result)}`);
      return;
    }
    const msg: LoginMessage = { type: "hm-login", result, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
    try {
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel(LOGIN_CHANNEL);
        ch.postMessage(msg);
        ch.close();
      }
      window.opener?.postMessage(msg, window.location.origin);
    } catch {
      // 원래 창과 연결이 끊겼어도 BroadcastChannel로 닿는다
    }
    window.close();
    // 브라우저가 스크립트로 닫기를 막으면 안내
    const t = window.setTimeout(() => setStuck(true), 400);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <main className="grid min-h-dvh place-items-center bg-[#f5f5f7] p-6 text-center text-[15px] text-[#1d1d1f]">
      <p className="flex flex-col gap-1">
        {stuck ? (
          <>
            <b>로그인 처리를 마쳤어요.</b>
            <span>이 창을 닫고 지도 화면으로 돌아가 주세요.</span>
          </>
        ) : (
          <span>로그인 처리 중…</span>
        )}
      </p>
    </main>
  );
}
