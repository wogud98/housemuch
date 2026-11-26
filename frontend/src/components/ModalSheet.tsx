"use client";

import { type ReactNode, useEffect } from "react";

/**
 * 가운데에 뜨는 작은 창의 공통 틀(로그인 안내·의견 보내기, 2026-11-26 공통화).
 * 뒤 바탕이 흐려지며 나타나고 사라진다(창과 같은 시간). 바깥을 누르거나 Esc로 닫는다.
 * cls는 Presence가 주는 나타남·사라짐 클래스(hm-sheet-enter / hm-sheet-exit).
 */
export default function ModalSheet({
  label,
  onClose,
  cls = "hm-sheet-enter",
  className = "w-[min(22rem,100%)]",
  children,
}: {
  label: string;
  onClose: () => void;
  cls?: string;
  className?: string; // 창 폭 등
  children: ReactNode;
}) {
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
    <div
      className={`fixed inset-0 z-50 grid place-items-center bg-black/20 px-4 transition-opacity motion-reduce:transition-none starting:opacity-0 ${
        cls.includes("exit") ? "opacity-0 duration-[220ms] ease-[var(--hm-ease-in)]" : "opacity-100 duration-[450ms] ease-[var(--hm-ease-out)]"
      }`}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <section role="dialog" aria-modal="true" aria-label={label} className={`hm-sheet ${cls} ${className} p-5 text-[#1d1d1f]`}>
        {children}
      </section>
    </div>
  );
}
