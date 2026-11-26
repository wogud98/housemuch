"use client";

import { useEffect, useId, useRef, useState } from "react";

import FacilityIcon from "@/components/FacilityIcon";
import LockMark from "@/components/LockMark";
import type { FacilityKind } from "@/lib/api";
import { RAMP_KEYS, RAMP_LABEL, RAMPS, type RampKey } from "@/lib/colors";
import { FACILITY_KINDS, FACILITY_STYLE } from "@/lib/facilities";
import { REDEV_STAGES } from "@/lib/mapStyle";
import { CURSOR_BASE_PX, CURSOR_SCALE_MAX, CURSOR_SCALE_MIN } from "@/lib/cursorScale";
import { MOTION } from "@/lib/motion";

export interface MapView {
  priceStrength: number; // 지역 색 진하기 0~1
  cursorScale: number; // 커서 크기(1 = 24px, 0.75~2.5)
  facilities: Partial<Record<FacilityKind, boolean>>; // 생활 시설 칩(처음엔 모두 꺼짐)
  ramp: RampKey; // 시세 색 체계(그라파이트·앰버·코발트·색각 친화)
  regulated: boolean; // 대출 규제지역 테두리(처음엔 켜짐)
  subway: boolean; // 지하철 노선(처음엔 켜짐)
  redevelopment: boolean; // 재개발·재건축 구역(서울은 단계별, 그 밖은 한 색. 처음엔 꺼짐)
}

/**
 * 지도 보기 설정(생활 시설, 지도 색, 시세 색 진하기). 화면 오른쪽 아래.
 * 평소에는 작은 버튼 하나로 접어 두고, 누르면 위로 펼친다(화면을 덜 차지하게, 사용자 요청 2026-11-23).
 * 접힌 버튼에도 켜 둔 생활 시설과 지금 지도 색을 작게 보여 준다.
 * 3D 건물은 항상 켜져 있어 설정이 없다(사용자 결정, 2026-11-19). 지하철 노선은 켜고 끌 수 있다(처음엔 켜짐, 2026-11-23).
 * 펼친 채로 지도를 누르거나 끌거나 휠로 확대·축소하면, 또는 Esc를 누르면 저절로 접힌다(사용자 요청 2026-11-23).
 */
export default function MapControls({
  value,
  onChange,
  locked = false,
  onLocked,
}: {
  value: MapView;
  onChange: (v: MapView) => void;
  locked?: boolean; // 로그인 전: 누르면 열지 않고 onLocked(로그인 안내)
  onLocked?: () => void;
}) {
  const [open, setOpen] = useState(false);
  // 접을 때 바로 지우지 않고 가속 퇴장 애니메이션(0.22초) 뒤에 지운다.
  // 애니메이션 끝 신호(animationend)는 오지 않을 때가 있어(측정: 투명한 패널이 남아 클릭을 막음) 시간으로 지운다
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (!closing) return;
    const t = window.setTimeout(() => setClosing(false), MOTION.exitMs + 30);
    return () => window.clearTimeout(t);
  }, [closing]);
  const close = () => {
    if (open) setClosing(true);
    setOpen(false);
  };
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  // 펼쳐 있을 때만: 이 부품 바깥에서 누르기·휠·Esc → 접기
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
        setClosing(true);
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault(); // 이 Esc는 여기서 처리함(지도 선택 해제와 겹치지 않게)
        setClosing(true);
        setOpen(false);
      }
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
  const set = (patch: Partial<MapView>) => onChange({ ...value, ...patch });
  const activeKinds = FACILITY_KINDS.filter((k) => value.facilities[k]);

  return (
    <div ref={rootRef}>
      {/* 펼침 패널은 아래 가운데 단추 줄 위에 가로로 넓게 뜬다(사용자 결정 2026-11-24). 줄 전체의 가운데에 맞춘다 */}
      {(open || closing) && (
        <div className="absolute bottom-[calc(100%+10px)] left-1/2 -translate-x-1/2">
        <section
          id={panelId}
          aria-label="지도 보기"
          inert={!open}
          className={`hm-glass ${open ? "hm-sheet-enter" : "hm-sheet-exit pointer-events-none"} grid w-[min(54rem,calc(100vw-2rem))] origin-bottom grid-cols-1 gap-x-5 gap-y-3.5 rounded-2xl p-4 text-xs text-[#1d1d1f] md:grid-cols-[1.25fr_1fr_1.15fr_1fr]`}
        >
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold">생활 시설</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="생활 시설">
              {FACILITY_KINDS.map((k) => {
                const on = !!value.facilities[k];
                const st = FACILITY_STYLE[k];
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    title={st.hint}
                    onClick={() =>
                      set({ facilities: { ...value.facilities, [k]: !on } })
                    }
                    className={`flex flex-1 items-center justify-center gap-1 rounded-full px-2 py-1.5 ring-1 transition-colors ${
                      on
                        ? "font-semibold text-white ring-transparent"
                        : "bg-white/80 text-[#1d1d1f] ring-black/10 hover:bg-white"
                    }`}
                    style={on ? { backgroundColor: st.color } : undefined}
                  >
                    <span
                      aria-hidden="true"
                      className="grid h-5 w-5 place-items-center rounded-full"
                      style={{
                        backgroundColor: on
                          ? "rgba(255,255,255,0.22)"
                          : st.color,
                      }}
                    >
                      <FacilityIcon kind={k} size={12} color="#ffffff" />
                    </span>
                    {st.label}
                  </button>
                );
              })}
            </div>
            {activeKinds.length > 0 && (
              <p className="text-[11px] leading-snug text-[#6e6e73]">
                지도를 더 확대하면 보입니다.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold">지도 색</span>
            <div
              role="radiogroup"
              aria-label="지도 색"
              className="grid grid-cols-2 gap-1.5"
            >
              {RAMP_KEYS.map((k) => {
                const on = value.ramp === k;
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => set({ ramp: k })}
                    className={`flex flex-col gap-1 rounded-lg px-2 py-1.5 text-left ring-1 transition-colors ${
                      on
                        ? "bg-white font-semibold text-[#1d1d1f] shadow-sm ring-2 ring-[#0a84ff]"
                        : "bg-white/70 text-[#3a3a3c] ring-black/10 hover:bg-white"
                    }`}
                  >
                    <span
                      className="flex h-2 overflow-hidden rounded-sm"
                      aria-hidden="true"
                    >
                      {RAMPS[k].map((c) => (
                        <span
                          key={c}
                          className="flex-1"
                          style={{ background: c }}
                        />
                      ))}
                    </span>
                    <span className="text-[11px]">{RAMP_LABEL[k]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5" role="group" aria-label="지도 위 표시">
            <span className="text-[12px] font-semibold">지도 위 표시</span>
            <SwitchRow
              label="지하철 노선"
              checked={value.subway}
              onChange={(on) => set({ subway: on })}
              icon={
                <span aria-hidden="true" className="flex w-5 flex-col gap-[2px]">
                  <span className="h-[2px] rounded-full bg-[#0052a4]" />
                  <span className="h-[2px] rounded-full bg-[#00a84d]" />
                  <span className="h-[2px] rounded-full bg-[#ef7c1c]" />
                </span>
              }
            />
            <SwitchRow
              label="재개발·재건축 구역"
              checked={value.redevelopment}
              onChange={(on) => set({ redevelopment: on })}
              icon={
                <span aria-hidden="true" className="grid w-5 grid-cols-4 gap-[1px]">
                  {REDEV_STAGES.map((s) => (
                    <span key={s.key} className="h-2.5 rounded-[1px]" style={{ background: s.color }} />
                  ))}
                </span>
              }
            />
            <SwitchRow
              label="대출 규제지역"
              checked={value.regulated}
              onChange={(on) => set({ regulated: on })}
              icon={<span aria-hidden="true" className="inline-block h-0 w-5 border-t-2 border-dashed border-[#5856d6]" />}
            />
          </div>

          <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="flex justify-between">
              <span className="text-[12px] font-semibold">지역 색 진하기</span>
              <span className="tabular-nums text-[#6e6e73]">
                {value.priceStrength === 0
                  ? "끔"
                  : `${Math.round(value.priceStrength * 100)}%`}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={Math.round(value.priceStrength * 100)}
              onChange={(e) =>
                set({ priceStrength: Number(e.target.value) / 100 })
              }
              className="accent-[#0a84ff]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="flex justify-between">
              <span className="text-[12px] font-semibold">커서 크기</span>
              <span className="tabular-nums text-[#6e6e73]">{Math.round(value.cursorScale * CURSOR_BASE_PX)}px</span>
            </span>
            <input
              type="range"
              min={CURSOR_SCALE_MIN * 100}
              max={CURSOR_SCALE_MAX * 100}
              step={25}
              value={Math.round(value.cursorScale * 100)}
              onChange={(e) => set({ cursorScale: Number(e.target.value) / 100 })}
              className="accent-[#0a84ff]"
            />
          </label>
          </div>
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
        className={`hm-glass relative flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full pl-3 pr-3.5 text-[14px] font-medium ${locked ? "text-[#8e8e93]" : "text-[#1d1d1f]"}`}
      >
        {/* 자물쇠는 모든 잠긴 버튼에서 오른쪽 위 모서리(사용자 결정 2026-11-24) */}
        {locked && <LockMark className="absolute -right-1 -top-1.5" />}
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2l9 5-9 5-9-5 9-5z" />
          <path d="M3 12l9 5 9-5" />
          <path d="M3 17l9 5 9-5" />
        </svg>
        지도 설정
        {/* 접혀 있어도 지금 상태가 보이게: 지도 색 막대 + 켜 둔 생활 시설 */}
        <span
          className="flex h-2 w-9 overflow-hidden rounded-sm"
          aria-hidden="true"
        >
          {RAMPS[value.ramp].map((c) => (
            <span key={c} className="flex-1" style={{ background: c }} />
          ))}
        </span>
        {activeKinds.map((k) => (
          <span
            key={k}
            aria-hidden="true"
            className="-ml-1 grid size-5 place-items-center rounded-full ring-2 ring-white"
            style={{ backgroundColor: FACILITY_STYLE[k].color }}
          >
            <FacilityIcon kind={k} size={11} color="#ffffff" />
          </span>
        ))}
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
          className={`transition-transform duration-300 ease-[var(--hm-ease-in-out)] ${open ? "rotate-180" : ""}`}
        >
          <path d="M6 15l6-6 6 6" />
        </svg>
        <span className="sr-only">{open ? "접기" : "펼치기"}</span>
      </button>
    </div>
  );
}

/** 켜기·끄기 한 줄(아이콘 + 이름 + 스위치) */
function SwitchRow({
  label,
  checked,
  onChange,
  icon,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  icon: React.ReactNode;
}) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-2 text-[12px]">
        {icon}
        {label}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-[22px] w-[38px] cursor-pointer appearance-none rounded-full bg-[#e9e9eb] transition-colors before:block before:size-[18px] before:translate-x-[2px] before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-[#34c759] checked:before:translate-x-[18px]"
      />
    </label>
  );
}
