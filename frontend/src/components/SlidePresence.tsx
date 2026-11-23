"use client";

import { type ReactNode, useEffect, useState } from "react";

import { MOTION } from "@/lib/motion";

/**
 * 패널 여닫기 공통 움직임(사용자 결정 2026-11-23: 모든 패널은 "살 수 있는 곳" 패널처럼 미끄러져 여닫는다).
 * value가 생기면 화면 밖에서 미끄러져 들어오고, null이 되면 마지막 내용 그대로 미끄러져 나간 뒤 사라진다.
 * - side: 패널이 붙어 있는 쪽(left·right·bottom). 휴대폰 너비에서는 left·right도 아래에서 올라온다(globals.css)
 * - 0.45초 가속 후 감속(--hm-ease-in-out). '동작 줄이기' 설정이면 흐려지기만
 */
export default function SlidePresence<T>({
  value,
  side,
  className = "",
  render,
}: {
  value: T | null;
  side: "left" | "right" | "bottom";
  className?: string;
  render: (v: T) => ReactNode;
}) {
  const [kept, setKept] = useState<T | null>(value);
  const [leaving, setLeaving] = useState(false);

  // 화면을 그리는 중에 상태를 맞춘다(React가 허용하는 "props 바뀜에 따른 상태 조정" 방식)
  if (value !== null && value !== kept) setKept(value);
  if (value !== null && leaving) setLeaving(false);
  if (value === null && kept !== null && !leaving) setLeaving(true);

  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => {
      setKept(null);
      setLeaving(false);
    }, MOTION.slideMs);
    return () => window.clearTimeout(t);
  }, [leaving]);

  if (kept === null) return null;
  return (
    <div inert={leaving} className={`${leaving ? `hm-slide-out-${side}` : `hm-slide-in-${side}`} ${className}`}>
      {render(kept)}
    </div>
  );
}
