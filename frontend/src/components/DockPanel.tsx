"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import LockMark from "@/components/LockMark";
import { MOTION } from "@/lib/motion";

/**
 * 화면 아래 단추 줄의 "누르면 위로 펼쳐지는 설정 단추" 공통 부품(지도 표시·테마가 함께 씀, 2026-11-26 분리).
 * - 펼친 채 바깥을 누르거나 휠로 확대·축소하면, 또는 Esc를 누르면 접힌다(다른 단추를 누르면 이쪽은 접힘)
 * - 접을 때는 가속 퇴장(0.22초) 뒤에 지운다. animationend가 안 올 때가 있어 시간으로 지운다
 * - locked면 펼치지 않고 onLocked(로그인 안내)
 * 펼침 상자는 단추 줄 전체의 가운데 위에 뜬다(가장 가까운 위치 기준 상자 = 단추 줄).
 */
export default function DockPanel({
  label,
  icon,
  summary,
  panelLabel,
  panelClassName,
  locked = false,
  onLocked,
  children,
}: {
  label: string;
  icon: ReactNode;
  summary?: ReactNode; // 접혀 있어도 지금 상태를 작게(예: 지도 색 막대, 켠 시설)
  panelLabel: string;
  panelClassName: string; // 펼침 상자 폭·배치(grid 등)
  locked?: boolean;
  onLocked?: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!closing) return;
    const t = window.setTimeout(() => setClosing(false), MOTION.exitMs + 30);
    return () => window.clearTimeout(t);
  }, [closing]);

  const close = () => {
    setClosing(true);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // 이 Esc는 여기서 처리(지도 선택 해제와 겹치지 않게)
      close();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("wheel", outside, { capture: true, passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("wheel", outside, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef}>
      {(open || closing) && (
        <div className="absolute bottom-[calc(100%+10px)] left-1/2 -translate-x-1/2">
          <section
            id={panelId}
            aria-label={panelLabel}
            inert={!open}
            className={`hm-glass ${open ? "hm-sheet-enter" : "hm-sheet-exit pointer-events-none"} origin-bottom rounded-2xl p-4 text-xs text-[#1d1d1f] ${panelClassName}`}
          >
            {children}
          </section>
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (locked && !open) onLocked?.();
          else if (open) close();
          else {
            setClosing(false);
            setOpen(true);
          }
        }}
        title={locked ? "로그인 후 이용할 수 있습니다" : undefined}
        className={`hm-glass relative flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full pl-3 pr-3.5 text-[14px] max-[479px]:gap-1.5 max-[479px]:px-3 font-medium ${locked ? "text-[#8e8e93]" : "text-[#1d1d1f]"}`}
      >
        {/* 자물쇠는 모든 잠긴 버튼에서 오른쪽 위 모서리(사용자 결정 2026-11-24) */}
        {locked && <LockMark className="absolute -right-1 -top-1.5" />}
        {icon}
        {/* 아주 좁은 창(480px 미만)은 아이콘만: 단추 줄이 화면 밖으로 넘치지 않게(사용자 보고 2026-11-26). 글자는 화면 읽기용으로 남김 */}
        <span className="max-[479px]:sr-only">{label}</span>
        {summary && <span className="contents max-[479px]:hidden">{summary}</span>}
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#6e6e73"
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`transition-transform duration-300 ease-[var(--hm-ease-in-out)] motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        >
          <path d="M6 15l6-6 6 6" />
        </svg>
        <span className="sr-only">{open ? "접기" : "펼치기"}</span>
      </button>
    </div>
  );
}
