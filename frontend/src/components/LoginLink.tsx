"use client";

import type { ReactNode } from "react";

import { loginUrl } from "@/lib/api";
import { type Provider, startLogin } from "@/lib/loginPopup";

/**
 * Google·카카오 로그인 링크. 누르면 팝업에서 로그인해 지금 화면(지도 위치·선택·상담창)을 그대로 둔다.
 * 팝업이 막히면 페이지 이동으로 로그인한다. 스크립트가 없을 때도 링크로 동작한다.
 */
export default function LoginLink({ provider, className, children }: { provider: Provider; className?: string; children: ReactNode }) {
  return (
    <a
      href={loginUrl(provider)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // 새 탭으로 열기는 그대로
        e.preventDefault();
        startLogin(provider);
      }}
      className={className}
    >
      {children}
    </a>
  );
}
