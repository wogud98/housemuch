"use client";

import Presence from "@/components/Presence";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const WIDTH = 288; // w-72
const GAP = 6;
const MARGIN = 8; // 화면 가장자리 여백

/**
 * 누르면 열리는 작은 설명 상자(용어 설명·출처). 바깥을 누르거나 Esc로 닫힌다.
 * 스크롤되는 패널 안에서 잘리지 않도록 상자는 화면 맨 위층(body)에 띄우고, 버튼 아래(자리가 없으면 위)에
 * 화면 안으로 들어오게 놓는다.
 */
export default function Popover({
  trigger,
  label,
  children,
  triggerClassName = "",
  boxClassName = "bg-white",
}: {
  trigger: ReactNode;
  label: string;
  // 내용. 안에서 상자를 닫아야 하면(예: 메뉴 항목을 누르면 닫힘) 닫기 함수를 받는 함수로 준다
  children: ReactNode | ((close: () => void) => ReactNode);
  triggerClassName?: string;
  boxClassName?: string; // 상자 바탕(기본 흰색). 흰 패널 위에서 구분되게 바꿀 때
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLSpanElement>(null);

  // 열릴 때·스크롤·크기 바뀔 때 위치 다시 계산
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const b = buttonRef.current?.getBoundingClientRect();
      if (!b) return;
      const h = boxRef.current?.offsetHeight ?? 0;
      const left = Math.min(Math.max(b.left - 8, MARGIN), window.innerWidth - WIDTH - MARGIN);
      const below = b.bottom + GAP;
      const top = below + h + MARGIN > window.innerHeight && b.top - GAP - h > MARGIN ? b.top - GAP - h : below;
      setPos({ left, top });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target;
      if (!(t instanceof Node)) return;
      if (buttonRef.current?.contains(t) || boxRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault(); // 이 Esc는 여기서 처리함(지도 선택 해제와 겹치지 않게)
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => {
          setPos(null);
          setOpen((o) => !o);
        }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {/* 열고 닫을 때 모두 움직임(닫힐 때 0.22초 가속으로 빠짐, Presence) */}
      <Presence
        value={open || null}
        render={(_, cls) =>
        createPortal(
          <span
            ref={boxRef}
            id={id}
            role="dialog"
            aria-label={label}
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: WIDTH }}
            className={`${cls} ${boxClassName} fixed z-50 block rounded-xl p-3 text-left text-[13px] font-normal leading-relaxed text-[#1d1d1f] shadow-[0_0_0_0.5px_rgba(0,0,0,0.1),0_12px_32px_rgba(0,0,0,0.18)]`}
          >
            {typeof children === "function" ? children(() => setOpen(false)) : children}
          </span>,
          document.body,
        )
        }
      />
    </>
  );
}
