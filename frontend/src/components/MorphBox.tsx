"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";

import { MOTION } from "@/lib/motion";

/**
 * 내용이 바뀔 때(접힘 ↔ 펼침) 크기를 자연스럽게 늘이고 줄이는 상자(사용자 요청 2026-11-26).
 * 자리·크기가 바뀌는 움직임이라 사이트 규칙대로 가속 후 감속(--hm-ease-in-out), 패널 여닫기와 같은 0.45초.
 * 새 내용은 살짝 나타난다(hm-morph-in). 움직임 줄이기 설정이면 바로 바뀐다.
 * 구현: 바뀌기 전 크기(ResizeObserver로 늘 기억)에서 새 크기로 width·height를 옮긴 뒤 원래대로 둔다.
 */
export default function MorphBox({ stateKey, children, radius = 16 }: { stateKey: string; children: ReactNode; radius?: number }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const last = useRef<{ w: number; h: number } | null>(null);
  const animating = useRef(false);

  // 평소 크기를 늘 기억(내용이 데이터 때문에 바뀌어도 다음 움직임의 출발 크기가 맞게)
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (!animating.current) last.current = { w: el.offsetWidth, h: el.offsetHeight };
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const box = outer.current;
    const el = inner.current;
    if (!box || !el) return;
    const to = { w: el.offsetWidth, h: el.offsetHeight };
    const from = last.current;
    last.current = to;
    if (!from || (from.w === to.w && from.h === to.h)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    animating.current = true;
    Object.assign(box.style, { width: `${from.w}px`, height: `${from.h}px`, overflow: "hidden", borderRadius: `${radius}px` });
    void box.offsetWidth; // 출발 크기를 먼저 그리게
    const ms = MOTION.slideMs;
    box.style.transition = `width ${ms}ms var(--hm-ease-in-out), height ${ms}ms var(--hm-ease-in-out)`;
    Object.assign(box.style, { width: `${to.w}px`, height: `${to.h}px` });
    const t = window.setTimeout(() => {
      box.removeAttribute("style");
      animating.current = false;
      last.current = { w: el.offsetWidth, h: el.offsetHeight };
    }, ms + 30);
    return () => window.clearTimeout(t);
    // 크기 움직임은 접힘 상태가 바뀔 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateKey]);

  return (
    <div ref={outer}>
      <div ref={inner} key={stateKey} className="hm-morph-in w-max">
        {children}
      </div>
    </div>
  );
}
