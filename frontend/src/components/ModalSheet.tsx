"use client";

import { type ReactNode, useEffect, useRef } from "react";

/**
 * 가운데에 뜨는 작은 창의 공통 틀(로그인 안내·의견 보내기, 2026-11-26 공통화).
 * 뒤 바탕이 흐려지며 나타나고 사라진다(창과 같은 시간). 바깥을 누르거나 Esc로 닫는다.
 * cls는 Presence가 주는 나타남·사라짐 클래스(hm-sheet-enter / hm-sheet-exit).
 * 키보드: 열리면 창 안으로 초점이 들어가고(이미 autoFocus된 칸이 있으면 그대로), Tab은 창 안에서만 돌며,
 * 닫히면 열기 전 초점(누른 단추)으로 돌아간다(2026-11-26 검토).
 */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select, [tabindex]:not([tabindex="-1"])';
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
  const boxRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const box = boxRef.current;
    if (box && !box.contains(document.activeElement)) box.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => before?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !boxRef.current) return;
      const items = [...boxRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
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
      <section ref={boxRef} role="dialog" aria-modal="true" aria-label={label} className={`hm-sheet ${cls} ${className} p-5 text-[#1d1d1f]`}>
        {children}
      </section>
    </div>
  );
}
