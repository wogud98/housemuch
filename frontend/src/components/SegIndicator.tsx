"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * 선택 버튼 묶음(hm-seg)의 흰 하이라이트가 고른 칸으로 미끄러져 이동한다(사용자 요청 2026-11-23).
 * 묶음 상자 안 맨 앞에 넣고, 묶음 상자에 hm-seg-slide 클래스를 준다. watch에 지금 고른 값을 넘기면 그때마다 다시 잰다.
 * 고른 칸은 aria-checked="true" 또는 안에 체크된 라디오가 있는 .hm-seg-item.
 */
export default function SegIndicator({ watch }: { watch: unknown }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [ready, setReady] = useState(false); // 처음 한 번은 움직이지 않고 제자리에 놓는다

  useLayoutEffect(() => {
    const group = ref.current?.parentElement;
    if (!group) return;
    const measure = () => {
      const active = group.querySelector<HTMLElement>(
        '.hm-seg-item[aria-checked="true"], .hm-seg-item:has(input:checked)',
      );
      if (!active) return setBox(null);
      setBox({ left: active.offsetLeft, top: active.offsetTop, width: active.offsetWidth, height: active.offsetHeight });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(group);
    return () => ro.disconnect();
  }, [watch]);

  useLayoutEffect(() => {
    if (box && !ready) {
      const id = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(id);
    }
  }, [box, ready]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={`hm-seg-indicator ${ready ? "" : "hm-seg-indicator-still"}`}
      style={box ? { left: box.left, top: box.top, width: box.width, height: box.height } : { opacity: 0 }}
    />
  );
}
