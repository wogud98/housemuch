"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";

import { MOTION } from "@/lib/motion";

/**
 * 내용이 바뀔 때(접힘 ↔ 펼침) 크기를 자연스럽게 늘이고 줄이는 상자(사용자 요청 2026-11-26).
 * 자리·크기가 바뀌는 움직임이라 사이트 규칙대로 가속 후 감속(--hm-ease-in-out), 패널 여닫기와 같은 0.45초.
 * 새 내용은 살짝 나타난다(hm-morph-in). 움직임 줄이기 설정이면 바로 바뀐다.
 * 구현: 바뀌기 전 크기(ResizeObserver로 늘 기억)에서 새 크기로 width·height를 옮긴 뒤 원래대로 둔다.
 */
export default function MorphBox({
  stateKey,
  children,
  radius = 16,
  auto = false,
  fill = false,
}: {
  stateKey: string;
  children: ReactNode;
  radius?: number;
  auto?: boolean; // true: 내용 크기가 데이터 때문에 바뀔 때도(줄이 생기고 사라짐 등) 늘 따라 움직인다
  fill?: boolean; // true: 부모 폭을 그대로 채우고 높이만 움직인다(상담 풍선·패널 본문 안)
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const last = useRef<{ w: number; h: number } | null>(null);
  const animating = useRef(false);

  const timer = useRef(0);

  /** 기억해 둔 크기(from)에서 지금 내용 크기로 상자를 옮긴다 */
  const morph = () => {
    const box = outer.current;
    const el = inner.current;
    if (!box || !el) return;
    const to = { w: el.offsetWidth, h: el.offsetHeight };
    const from = last.current;
    last.current = to;
    if (!from || (from.w === to.w && from.h === to.h)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    window.clearTimeout(timer.current);
    animating.current = true;
    const ms = MOTION.slideMs;
    // 움직이는 중에 또 바뀌면 지금 보이는 크기에서 이어서
    const cur = box.style.height ? { w: box.offsetWidth, h: box.offsetHeight } : from;
    box.style.transition = "none";
    Object.assign(box.style, { height: `${cur.h}px`, overflow: "hidden", borderRadius: `${radius}px` });
    if (!fill) box.style.width = `${cur.w}px`;
    void box.offsetWidth; // 출발 크기를 먼저 그리게
    box.style.transition = `width ${ms}ms var(--hm-ease-in-out), height ${ms}ms var(--hm-ease-in-out)`;
    box.style.height = `${to.h}px`;
    if (!fill) box.style.width = `${to.w}px`;
    timer.current = window.setTimeout(() => {
      box.removeAttribute("style");
      animating.current = false;
      last.current = { w: el.offsetWidth, h: el.offsetHeight };
    }, ms + 30);
  };

  // 평소 크기를 늘 기억하고, auto면 크기가 바뀔 때마다 움직인다
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (animating.current) return;
      if (auto) morph();
      else last.current = { w: el.offsetWidth, h: el.offsetHeight };
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  // 접힘 상태 등 stateKey가 바뀌면 움직인다
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(morph, [stateKey]);

  return (
    <div ref={outer} className={fill ? "w-full" : undefined}>
      {/* 재는 상자는 그대로 두고(크기 관찰이 끊기지 않게), 안쪽만 stateKey로 새로 그려 살짝 나타나게 */}
      <div ref={inner} className={fill ? "w-full" : "w-max max-w-full"}>
        <div key={stateKey} className="hm-morph-in">
          {children}
        </div>
      </div>
    </div>
  );
}
