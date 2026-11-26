"use client";

import { type ReactNode, useEffect, useState } from "react";

import { MOTION } from "@/lib/motion";

/**
 * 갑자기 생기고 사라지던 작은 요소(말풍선·팝오버·목록·안내 줄)에 들어오고 나가는 움직임을 준다(2026-11-26 전수 점검).
 * value가 null이 아니면 보이고, null이 되면 마지막 값으로 0.22초 나가는 움직임(hm-sheet-exit, 가속)을 보여 준 뒤 지운다.
 * 들어올 때는 hm-sheet-enter(0.45초 감속). 움직임 줄이기 설정이면 두 클래스 모두 짧은 흐려짐으로 바뀐다(globals.css).
 * render(value, cls)의 cls를 맨 바깥 요소 className에 붙인다.
 */
export default function Presence<T>({
  value,
  render,
}: {
  value: T | null | undefined | false;
  render: (value: T, cls: string) => ReactNode;
}) {
  const shown = value === null || value === undefined || value === false ? null : value;
  const [last, setLast] = useState<T | null>(shown);
  const [leaving, setLeaving] = useState(false);
  if (shown !== null && (shown !== last || leaving)) {
    setLast(shown);
    setLeaving(false);
  } else if (shown === null && last !== null && !leaving) {
    setLeaving(true);
  }
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => {
      setLast(null);
      setLeaving(false);
    }, MOTION.exitMs);
    return () => window.clearTimeout(t);
  }, [leaving]);
  if (last === null) return null;
  return render(last, leaving ? "hm-sheet-exit pointer-events-none" : "hm-sheet-enter");
}
