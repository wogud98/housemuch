"use client";

import FacilityIcon from "@/components/FacilityIcon";
import type { FacilityKind } from "@/lib/api";
import { RAMP_KEYS, RAMP_LABEL, RAMPS, type RampKey } from "@/lib/colors";
import { FACILITY_KINDS, FACILITY_STYLE } from "@/lib/facilities";

export interface MapView {
  priceStrength: number; // 시세 색 진하기 0~1
  facilities: Partial<Record<FacilityKind, boolean>>; // 생활 시설 칩(처음엔 모두 꺼짐)
  ramp: RampKey; // 시세 색 체계(앰버·코발트·그라파이트·색각 친화)
}

/** 지도 보기 설정: 생활 시설 칩, 시세 색 진하기. 화면 오른쪽 아래. 지하철·3D 건물은 항상 켜져 있어 설정이 없다(사용자 결정, 2026-11-19). */
export default function MapControls({ value, onChange }: { value: MapView; onChange: (v: MapView) => void }) {
  const set = (patch: Partial<MapView>) => onChange({ ...value, ...patch });
  return (
    <section
      aria-label="지도 보기"
      className="flex w-56 flex-col gap-3 rounded-lg bg-white/95 p-3 text-xs text-neutral-900 shadow-md ring-1 ring-black/5"
    >
      <div className="flex flex-col gap-1.5">
        <span>생활 시설</span>
        <div className="flex gap-1.5" role="group" aria-label="생활 시설">
          {FACILITY_KINDS.map((k) => {
            const on = !!value.facilities[k];
            const st = FACILITY_STYLE[k];
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                title={st.hint}
                onClick={() => set({ facilities: { ...value.facilities, [k]: !on } })}
                className={`flex flex-1 items-center justify-center gap-1 rounded-full px-2 py-1 ring-1 transition-colors ${
                  on ? "text-white ring-transparent" : "bg-white text-neutral-700 ring-neutral-300 hover:bg-neutral-50"
                }`}
                style={on ? { backgroundColor: st.color } : undefined}
              >
                <span
                  aria-hidden="true"
                  className="grid h-5 w-5 place-items-center rounded-full"
                  style={{ backgroundColor: on ? "rgba(255,255,255,0.22)" : st.color }}
                >
                  <FacilityIcon kind={k} size={12} color="#ffffff" />
                </span>
                {st.label}
              </button>
            );
          })}
        </div>
        {Object.values(value.facilities).some(Boolean) && (
          <p className="text-[11px] leading-snug text-neutral-500">지도를 더 확대하면 보입니다.</p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <span>지도 색</span>
        <div role="radiogroup" aria-label="지도 색" className="grid grid-cols-2 gap-1.5">
          {RAMP_KEYS.map((k) => {
            const on = value.ramp === k;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ ramp: k })}
                className={`flex flex-col gap-1 rounded-md px-2 py-1.5 text-left ring-1 transition-colors ${
                  on ? "bg-neutral-900 text-white ring-transparent" : "bg-white text-neutral-700 ring-neutral-300 hover:bg-neutral-50"
                }`}
              >
                <span className="flex h-2 overflow-hidden rounded-sm" aria-hidden="true">
                  {RAMPS[k].map((c) => (
                    <span key={c} className="flex-1" style={{ background: c }} />
                  ))}
                </span>
                <span className="text-[11px]">{RAMP_LABEL[k]}</span>
              </button>
            );
          })}
        </div>
      </div>
      <label className="flex flex-col gap-1">
        <span className="flex justify-between">
          <span>시세 색</span>
          <span className="tabular-nums text-neutral-500">
            {value.priceStrength === 0 ? "끔" : `${Math.round(value.priceStrength * 100)}%`}
          </span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={10}
          value={Math.round(value.priceStrength * 100)}
          onChange={(e) => set({ priceStrength: Number(e.target.value) / 100 })}
          className="accent-neutral-900"
        />
      </label>
    </section>
  );
}
