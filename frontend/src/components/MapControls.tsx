"use client";

import FacilityIcon from "@/components/FacilityIcon";
import DockPanel from "@/components/DockPanel";
import type { FacilityKind } from "@/lib/api";
import { RAMP_KEYS, RAMP_LABEL } from "@/lib/colors";
import { customThemeHint, type MapTheme, SATURATION, themeRamp, type ThemePreset } from "@/lib/mapTheme";
import { FACILITY_GROUPS, FACILITY_KINDS, FACILITY_STYLE } from "@/lib/facilities";
import { REDEV_STAGES } from "@/lib/mapStyle";
import { CURSOR_BASE_PX, CURSOR_SCALE_MAX, CURSOR_SCALE_MIN } from "@/lib/cursorScale";

export interface MapView {
  priceStrength: number; // 지역 색 진하기 0~1
  cursorScale: number; // 커서 크기(1 = 24px, 0.75~2.5)
  facilities: Partial<Record<FacilityKind, boolean>>; // 생활 시설 칩(처음엔 모두 꺼짐)
  theme: MapTheme; // 지도 색(기본 4가지 또는 직접 고른 두 색) + 채도(lib/mapTheme)
  regulated: boolean; // 대출 규제지역 테두리(처음엔 켜짐)
  subway: boolean; // 지하철 노선(처음엔 켜짐)
  redevelopment: boolean; // 재개발·재건축 구역(서울은 단계별, 그 밖은 한 색. 처음엔 꺼짐)
}

/**
 * 지도 설정 단추 두 개(사용자 결정 2026-11-26: 표기 켜고 끄기와 테마를 나눔). 여닫기 동작은 DockPanel 공통 부품.
 * - 지도 표시: 생활 시설, 지하철 노선, 재개발·재건축 구역, 대출 규제지역(켜고 끄기). 접힌 단추에 켠 시설을 작게
 * - 테마: 지도 색, 지역 색 진하기, 커서 크기. 접힌 단추에 지금 지도 색 막대를 작게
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
  const set = (patch: Partial<MapView>) => onChange({ ...value, ...patch });
  const setTheme = (patch: Partial<MapTheme> & { preset?: ThemePreset }) => set({ theme: { ...value.theme, ...patch } });
  const activeKinds = FACILITY_KINDS.filter((k) => value.facilities[k]);

  return (
    <>
      <DockPanel
        label="지도 표시"
        panelLabel="지도 표시"
        locked={locked}
        onLocked={onLocked}
        panelClassName="grid w-[min(36rem,calc(100vw-2rem))] grid-cols-1 gap-x-5 gap-y-3.5 sm:grid-cols-[1.3fr_1fr]"
        icon={
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 2l9 5-9 5-9-5 9-5z" />
            <path d="M3 12l9 5 9-5" />
            <path d="M3 17l9 5 9-5" />
          </svg>
        }
        summary={activeKinds.map((k) => (
          <span
            key={k}
            aria-hidden="true"
            className="-ml-1 grid size-5 place-items-center rounded-full ring-2 ring-white"
            style={{ backgroundColor: FACILITY_STYLE[k].color }}
          >
            <FacilityIcon kind={k} size={11} color="#ffffff" />
          </span>
        ))}
      >
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold">생활 시설</span>
            {/* 대분류(교육·의료·생활)마다 한 줄: lib/facilities FACILITY_GROUPS */}
            {FACILITY_GROUPS.map((group) => (
              <div key={group.label} className="flex items-center gap-2">
                <span className="w-7 flex-none text-[11px] font-semibold text-[#6e6e73]">{group.label}</span>
                <div className="flex flex-1 flex-wrap gap-1.5" role="group" aria-label={`생활 시설 ${group.label}`}>
                  {group.kinds.map((k) => {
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
              </div>
            ))}
            {activeKinds.length > 0 && (
              <p className="text-[11px] leading-snug text-[#6e6e73]">
                지도를 더 확대하면 보입니다.
              </p>
            )}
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

      </DockPanel>
      <DockPanel
        label="테마"
        panelLabel="지도 테마"
        locked={locked}
        onLocked={onLocked}
        panelClassName="grid w-[min(30rem,calc(100vw-2rem))] grid-cols-1 gap-x-5 gap-y-3.5 sm:grid-cols-2"
        icon={
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="13.5" cy="6.5" r="1.5" />
            <circle cx="17.5" cy="10.5" r="1.5" />
            <circle cx="8.5" cy="7.5" r="1.5" />
            <circle cx="6.5" cy="12.5" r="1.5" />
            <path d="M12 2a10 10 0 0 0 0 20c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16a6 6 0 0 0 6-6c0-4.9-4.5-8.6-10-8.6z" />
          </svg>
        }
        summary={
          <span className="flex h-2 w-9 overflow-hidden rounded-sm" aria-hidden="true">
            {themeRamp(value.theme).map((c, i) => (
              <span key={i} className="flex-1" style={{ background: c }} />
            ))}
          </span>
        }
      >
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold">지도 색</span>
            <div
              role="radiogroup"
              aria-label="지도 색"
              className="grid grid-cols-2 gap-1.5"
            >
              {[...RAMP_KEYS, "custom" as const].map((k) => {
                const on = value.theme.preset === k;
                // 미리보기 막대: 그 색 체계에 지금 채도를 적용한 모습
                const preview = themeRamp({ ...value.theme, preset: k });
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setTheme({ preset: k })}
                    className={`flex flex-col gap-1 rounded-lg px-2 py-1.5 text-left ring-1 transition-colors ${
                      on
                        ? "bg-white font-semibold text-[#1d1d1f] shadow-sm ring-2 ring-[#0a84ff]"
                        : "bg-white/70 text-[#3a3a3c] ring-black/10 hover:bg-white"
                    }`}
                  >
                    <span className="flex h-2 overflow-hidden rounded-sm" aria-hidden="true">
                      {preview.map((c, i) => (
                        <span key={i} className="flex-1" style={{ background: c }} />
                      ))}
                    </span>
                    <span className="text-[11px]">{k === "custom" ? "직접 고르기" : RAMP_LABEL[k]}</span>
                  </button>
                );
              })}
            </div>
            {value.theme.preset === "custom" && (
              <div className="flex flex-col gap-1.5 pt-1">
                <div className="flex items-center gap-3">
                  {(["low", "high"] as const).map((end) => (
                    <label key={end} className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={value.theme[end]}
                        onChange={(e) => setTheme({ [end]: e.target.value })}
                        className="size-7 cursor-pointer rounded-md border-0 bg-transparent p-0"
                      />
                      <span className="text-[11px] text-[#3a3a3c]">{end === "low" ? "싼 곳" : "비싼 곳"}</span>
                    </label>
                  ))}
                </div>
                {customThemeHint(value.theme) && (
                  <span className="text-[11px] text-[#b25000]">{customThemeHint(value.theme)}</span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="flex justify-between">
              <span className="text-[12px] font-semibold">채도</span>
              <span className="tabular-nums text-[#6e6e73]">
                {value.theme.saturation === 0 ? "흑백" : `${Math.round(value.theme.saturation * 100)}%`}
              </span>
            </span>
            <input
              type="range"
              min={SATURATION.min * 100}
              max={SATURATION.max * 100}
              step={SATURATION.step * 100}
              value={Math.round(value.theme.saturation * 100)}
              onChange={(e) => setTheme({ saturation: Number(e.target.value) / 100 })}
              className="accent-[#0a84ff]"
            />
          </label>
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
      </DockPanel>
    </>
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
