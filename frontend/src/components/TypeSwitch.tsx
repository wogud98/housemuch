"use client";

import { useEffect, useRef, useState } from "react";

import Presence from "@/components/Presence";
import SegIndicator from "@/components/SegIndicator";
import type { HousingType } from "@/lib/api";

export const HOUSING_TYPES: { value: HousingType; label: string }[] = [
  { value: "apartment", label: "아파트" },
  { value: "officetel", label: "오피스텔" },
  { value: "row_house", label: "연립·다세대" },
  { value: "detached", label: "단독·다가구" },
];

/**
 * 주택 유형 전환. 넓은 화면(1024px~)은 라디오 버튼 묶음(키보드 화살표로도 고름),
 * 그보다 좁으면 "아파트 ⌄" 단추 하나로 접고 누르면 목록이 펼쳐진다(위쪽 막대 한 줄 유지, 사용자 결정 2026-11-26).
 */
export default function TypeSwitch({ value, onChange }: { value: HousingType; onChange: (t: HousingType) => void }) {
  return (
    <>
      <fieldset className="hm-glass hm-seg-slide flex shrink-0 gap-0.5 rounded-xl p-[3px] text-[14px] text-[#1d1d1f] max-lg:hidden xl:text-[14px]">
        <legend className="sr-only">주택 유형</legend>
        <SegIndicator watch={value} />
        {HOUSING_TYPES.map((t) => (
          <label
            key={t.value}
            data-label={t.label}
            className="hm-seg-item cursor-pointer whitespace-nowrap px-2.5 py-2 xl:px-3.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#0a84ff]"
          >
            <input type="radio" name="housing-type" value={t.value} checked={value === t.value} onChange={() => onChange(t.value)} className="sr-only" />
            {t.label}
          </label>
        ))}
      </fieldset>
      <TypeMenu value={value} onChange={onChange} />
    </>
  );
}

/** 좁은 화면용: 고른 유형 하나만 보이고, 누르면 목록(들어오고 나가는 움직임, 바깥 클릭·Esc로 닫힘) */
function TypeMenu({ value, onChange }: { value: HousingType; onChange: (t: HousingType) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = HOUSING_TYPES.find((t) => t.value === value)?.label ?? "주택 유형";

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={box} className="relative shrink-0 lg:hidden">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`주택 유형: ${current}`}
        onClick={() => setOpen((o) => !o)}
        className="hm-glass flex h-[46px] items-center gap-1 whitespace-nowrap rounded-xl px-3 text-[14px] font-medium text-[#1d1d1f] sm:text-[13px]"
      >
        {current}
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`transition-transform duration-300 ease-[var(--hm-ease-in-out)] motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <Presence
        value={open || null}
        render={(_, cls) => (
          <ul role="listbox" aria-label="주택 유형" className={`hm-sheet ${cls} absolute right-0 top-full z-20 mt-2 min-w-[9rem] py-1 text-[14px] text-[#1d1d1f]`}>
            {HOUSING_TYPES.map((t) => (
              <li key={t.value} role="option" aria-selected={value === t.value}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(t.value);
                    setOpen(false);
                  }}
                  className={`flex min-h-10 w-full items-center justify-between gap-3 px-3.5 text-left hover:bg-[rgba(10,132,255,0.08)] ${value === t.value ? "font-semibold text-[#0058b0]" : ""}`}
                >
                  {t.label}
                  {value === t.value && <span aria-hidden="true">✓</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      />
    </div>
  );
}
