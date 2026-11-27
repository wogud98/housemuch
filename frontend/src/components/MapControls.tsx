"use client";

import { FillSwatch, RedevSwatch, RegulatedSwatch } from "@/components/ColorSwatch";
import FacilityIcon from "@/components/FacilityIcon";
import DockPanel from "@/components/DockPanel";
import type { FacilityKind } from "@/lib/api";
import { setColorAssist, useColorAssist } from "@/lib/colorAssist";
import { RAMP_LABEL } from "@/lib/colors";
import {
  budgetSteps,
  budgetThemeHint,
  customThemeHint,
  type MapTheme,
  SATURATION,
  THEME_PRESETS,
  type ThemeKind,
  themeRamp,
  type ThemePreset,
} from "@/lib/mapTheme";
import { FACILITY_GROUPS, FACILITY_KINDS, FACILITY_STYLE } from "@/lib/facilities";
import { REDEV_STAGES } from "@/lib/mapStyle";
import type { SwatchFill } from "@/lib/pattern";
import { CURSOR_BASE_PX, CURSOR_SCALE_MAX, CURSOR_SCALE_MIN } from "@/lib/cursorScale";

export interface MapView {
  priceStrength: number; // 지역 색 진하기 0~1
  cursorScale: number; // 커서 크기(1 = 24px, 0.75~2.5)
  facilities: Partial<Record<FacilityKind, boolean>>; // 생활 시설 칩(처음엔 모두 꺼짐)
  theme: MapTheme; // 시세 지도 색(색 체계 또는 직접 고른 두 색) + 채도(lib/mapTheme)
  budgetTheme: MapTheme; // 살 수 있는 곳 지도 색(따로 고름, 사용자 결정 2026-11-27)
  regulated: boolean; // 대출 규제지역 테두리(처음엔 켜짐)
  subway: boolean; // 지하철 노선(처음엔 켜짐)
  redevelopment: boolean; // 재개발·재건축 구역(서울은 단계별, 그 밖은 한 색. 처음엔 꺼짐)
}

/**
 * 지도 설정 단추 두 개(사용자 결정 2026-11-26: 표기 켜고 끄기와 테마를 나눔). 여닫기 동작은 DockPanel 공통 부품.
 * - 지도 표시: 생활 시설, 지하철 노선, 재개발·재건축 구역, 대출 규제지역(켜고 끄기).
 *   접힌 단추에는 켠 시설을 보이지 않는다(시설이 많아져 단추가 길어짐, 사용자 결정 2026-11-26)
 * - 테마: 지도 색(지금 보는 모드의 것: 시세 / 살 수 있는 곳), 지역 색 진하기, 커서 크기. 접힌 단추에 지금 지도 색 막대를 작게.
 *   맨 아래 "색 구분 돕기"는 모드와 상관없는 사이트 전체 설정(lib/colorAssist가 켬/끔을 가진다, 사용자 결정 2026-11-27)
 * 3D 건물은 항상 켜져 있어 설정이 없다(사용자 결정, 2026-11-19). 지하철 노선은 켜고 끌 수 있다(처음엔 켜짐, 2026-11-23).
 * 펼친 채로 지도를 누르거나 끌거나 휠로 확대·축소하면, 또는 Esc를 누르면 저절로 접힌다(사용자 요청 2026-11-23).
 */
export default function MapControls({
  value,
  onChange,
  themeKind,
  locked = false,
  onLocked,
}: {
  value: MapView;
  onChange: (v: MapView) => void;
  themeKind: ThemeKind; // 테마 창이 고치는 모드(지금 지도 모드)
  locked?: boolean; // 로그인 전: 누르면 열지 않고 onLocked(로그인 안내)
  onLocked?: () => void;
}) {
  const set = (patch: Partial<MapView>) => onChange({ ...value, ...patch });
  // 지금 모드의 테마만 고친다
  const themeKey = themeKind === "budget" ? "budgetTheme" : "theme";
  const theme = value[themeKey];
  const setTheme = (patch: Partial<MapTheme> & { preset?: ThemePreset }) => set({ [themeKey]: { ...theme, ...patch } });
  // 지도에 실제로 칠하는 색(살 수 있는 곳은 4단계)
  const colorsOf = (t: MapTheme) => (themeKind === "budget" ? budgetSteps(t) : themeRamp(t));
  const hint = customThemeHint(theme) ?? (themeKind === "budget" ? budgetThemeHint(theme) : null);
  const activeKinds = FACILITY_KINDS.filter((k) => value.facilities[k]);
  const colorAssist = useColorAssist();

  return (
    <>
      <DockPanel
        label="지도 표시"
        panelLabel="지도 표시"
        locked={locked}
        onLocked={onLocked}
        panelClassName="grid w-[min(36rem,calc(100vw-2rem))] grid-cols-1 gap-x-5 gap-y-3.5 sm:grid-cols-[1.3fr_1fr]"
        icon={
          // 눈: 지도 위에 무엇을 보일지(사용자 결정 2026-11-27)
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        }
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
                    <RedevSwatch key={s.key} stageGroup={s.key} compact />
                  ))}
                </span>
              }
            />
            <SwitchRow
              label="대출 규제지역"
              checked={value.regulated}
              onChange={(on) => set({ regulated: on })}
              icon={<RegulatedSwatch />}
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
            {colorsOf(theme).map((c, i) => (
              <span key={i} className="flex-1" style={{ background: c }} />
            ))}
          </span>
        }
      >
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold">{themeKind === "budget" ? "지도 색 · 살 수 있는 곳" : "지도 색 · 시세"}</span>
            <div role="radiogroup" aria-label="지도 색" className="grid grid-cols-2 gap-1.5">
              {THEME_PRESETS[themeKind].map((k) => {
                const on = theme.preset === k;
                // 미리보기 막대: 그 색 체계에 지금 채도를 적용한 모습
                const preview = colorsOf({ ...theme, preset: k });
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setTheme({ preset: k })}
                    className={`flex flex-col gap-1 rounded-lg px-2 py-1.5 text-left ring-1 transition-colors ${tileClass(on)}`}
                  >
                    <span className="flex h-2 overflow-hidden rounded-sm" aria-hidden="true">
                      {preview.map((c, i) => (
                        <span key={i} className="flex-1" style={{ background: c }} />
                      ))}
                    </span>
                    <span className="text-[11px]">{RAMP_LABEL[k]}</span>
                  </button>
                );
              })}
              <CustomThemeTile
                theme={theme}
                colors={colorsOf({ ...theme, preset: "custom" })}
                onChange={(patch) => setTheme({ ...patch, preset: "custom" })}
              />
            </div>
            {hint && <span className="whitespace-nowrap text-[11px] text-[#b25000]">{hint}</span>}
          </div>

          <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="flex justify-between">
              <span className="text-[12px] font-semibold">채도</span>
              <span className="tabular-nums text-[#6e6e73]">
                {theme.saturation === 0 ? "흑백" : `${Math.round(theme.saturation * 100)}%`}
              </span>
            </span>
            <input
              type="range"
              min={SATURATION.min * 100}
              max={SATURATION.max * 100}
              step={SATURATION.step * 100}
              value={Math.round(theme.saturation * 100)}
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

          {/* 색 구분 돕기: 사이트 전체(시세·살 수 있는 곳 모두), 이 브라우저에 기억 */}
          <div className="flex flex-col gap-1 border-t border-black/[0.06] pt-3 sm:col-span-2">
            <SwitchRow
              label="색 구분 돕기"
              checked={colorAssist}
              onChange={setColorAssist}
              icon={
                <span aria-hidden="true" className="flex w-5 gap-[2px]">
                  <FillSwatch fill={ASSIST_ICON.dots} className="h-3 flex-1 rounded-[2px] ring-1 ring-black/30" />
                  <FillSwatch fill={ASSIST_ICON.hatch} className="h-3 flex-1 rounded-[2px] ring-1 ring-black/30" />
                </span>
              }
            />
            <p className="flex flex-col text-[11px] leading-snug text-[#6e6e73]">
              <span>색으로만 나누던 곳을 무늬·모양·밝기로도 나눕니다.</span>
              <span>이 브라우저에 기억합니다.</span>
            </p>
          </div>
      </DockPanel>
    </>
  );
}

/** "색 구분 돕기" 단추 그림: 점무늬·빗금 두 칸(무늬로 나눈다는 뜻) */
const ASSIST_ICON = {
  dots: { color: "#ffffff", pattern: { kind: "dots", ink: "#1d1d1f", alpha: 1 } },
  hatch: { color: "#ffffff", pattern: { kind: "hatch", ink: "#1d1d1f", alpha: 1 } },
} as const satisfies Record<string, SwatchFill>;

const tileClass = (on: boolean) =>
  on ? "bg-white font-semibold text-[#1d1d1f] shadow-sm ring-2 ring-[#0a84ff]" : "bg-white/70 text-[#3a3a3c] ring-black/10 hover:bg-white";

/**
 * "직접 고르기" 칸(사용자 결정 2026-11-27): 스펙트럼의 왼쪽 끝을 누르면 낮은 값 색, 오른쪽 끝을 누르면 높은 값 색을 고른다
 * (예전엔 아래에 따로 두 칸이 있었다). 끝은 작은 손잡이로 보여 누를 수 있음을 알린다. 이름을 누르면 지금 두 색으로 바로 고른다.
 * 단추 안에 입력 칸을 넣을 수 없어 칸 전체는 div, 이름만 radio 단추.
 */
function CustomThemeTile({
  theme,
  colors,
  onChange,
}: {
  theme: MapTheme;
  colors: string[];
  onChange: (patch: Partial<MapTheme>) => void;
}) {
  const on = theme.preset === "custom";
  const end = (side: "low" | "high") => (
    <label
      title={side === "low" ? "낮은 값 색 고르기" : "높은 값 색 고르기"}
      className="relative z-10 size-3.5 flex-none cursor-pointer rounded-[3px] shadow-[0_0_0_1.5px_#fff,0_0_0_2.5px_rgba(0,0,0,0.25)] focus-within:shadow-[0_0_0_1.5px_#fff,0_0_0_3px_#0a84ff]"
      style={{ background: side === "low" ? colors[0] : colors[colors.length - 1] }}
    >
      <input
        type="color"
        value={theme[side]}
        onChange={(e) => onChange({ [side]: e.target.value })}
        aria-label={side === "low" ? "직접 고르기: 낮은 값 색" : "직접 고르기: 높은 값 색"}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </label>
  );
  return (
    <div className={`flex flex-col gap-1 rounded-lg px-2 py-1.5 ring-1 transition-colors ${tileClass(on)}`}>
      <span className="flex items-center">
        {end("low")}
        <span className="-mx-0.5 flex h-2 flex-1 overflow-hidden" aria-hidden="true">
          {colors.slice(1, -1).map((c, i) => (
            <span key={i} className="flex-1" style={{ background: c }} />
          ))}
        </span>
        {end("high")}
      </span>
      <button type="button" role="radio" aria-checked={on} onClick={() => onChange({})} className="text-left text-[11px]">
        직접 고르기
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
