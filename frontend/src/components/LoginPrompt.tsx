"use client";

import { useEffect } from "react";

import LoginLink from "@/components/LoginLink";
import ProviderLogo from "@/components/ProviderLogo";

/** 로그인이 필요한 기능을 누르면 뜨는 작은 카드. 바깥을 누르거나 Esc로 닫는다. */
export default function LoginPrompt({ feature, onClose, cls = "hm-sheet-enter" }: { feature: string; onClose: () => void; cls?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    // 뒤 바탕도 흐려지며 나타나고 사라진다(카드와 같은 시간)
    <div
      className={`fixed inset-0 z-50 grid place-items-center bg-black/20 px-4 transition-opacity motion-reduce:transition-none starting:opacity-0 ${
        cls.includes("exit") ? "opacity-0 duration-[220ms] ease-[var(--hm-ease-in)]" : "opacity-100 duration-[450ms] ease-[var(--hm-ease-out)]"
      }`}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-label="로그인 필요" className={`hm-sheet ${cls} w-[min(22rem,100%)] p-5 text-[#1d1d1f]`}>
        <h2 className="text-[18px] font-bold">로그인이 필요합니다</h2>
        <p className="mt-1 flex flex-col text-[13px] text-[#6e6e73]">
          <span>‘{feature}’은 로그인 후 이용할 수 있습니다.</span>
          <span>지도·시세는 로그인 없이 볼 수 있습니다.</span>
        </p>
        <LoginLink provider="google" className="mt-4 flex h-10 items-center justify-center gap-2 rounded-lg bg-white text-[14px] font-medium ring-1 ring-black/15 hover:bg-[#f5f5f7]">
          <ProviderLogo provider="google" />
          Google로 계속하기
        </LoginLink>
        <LoginLink provider="kakao" className="mt-1.5 flex h-10 items-center justify-center gap-2 rounded-lg bg-[#fee500] text-[14px] font-medium text-black/85 hover:brightness-95">
          <ProviderLogo provider="kakao" />
          카카오로 계속하기
        </LoginLink>
        <button type="button" onClick={onClose} className="mt-2 w-full py-1.5 text-[13px] text-[#6e6e73] hover:text-[#1d1d1f]">
          닫기
        </button>
      </section>
    </div>
  );
}
