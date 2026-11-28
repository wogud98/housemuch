/**
 * 지도 테마(사용자 요청 2026-11-26: 색을 직접 고르고 채도도 조절).
 *
 * 테마 = 색 체계(기본 4가지 또는 "직접") + 직접 고른 두 색(낮은 값·높은 값) + 채도.
 * 실제로 칠할 7단계 색은 themeRamp 한 곳에서만 만든다(지도·범례·접힌 단추 막대가 모두 이 결과를 쓴다).
 *
 * 색 계산은 OKLab(사람 눈에 고르게 보이는 색 공간)에서 한다:
 * - 직접 고른 두 색 사이를 7단계로 나눌 때 단계 간격이 눈에 고르게 보인다(sRGB로 섞으면 가운데가 탁해진다)
 * - 채도는 밝기·색상은 그대로 두고 선명함(chroma)만 곱한다. 화면에 못 그리는 색이 되면 선명함만 줄여 맞춘다
 */

import { BUDGET_RAMP_KEYS, DEFAULT_RAMP, PRICE_RAMP_KEYS, RAMPS, type RampKey } from "@/lib/colors";
import { SELECTION_ASSIST_COLOR, SELECTION_COLOR, SELECTION_COLOR_ON_BLUE } from "@/lib/mapStyle";

export type ThemePreset = RampKey | "custom";
export type MapTheme = { preset: ThemePreset; low: string; high: string; saturation: number };

export const SATURATION = { min: 0, max: 2, step: 0.1 } as const;
const STEPS = 7; // ADR-0003: 분위수 7단계

export const DEFAULT_THEME: MapTheme = {
  preset: DEFAULT_RAMP,
  // "직접" 처음 값: 옅은 하늘 → 남색(눌러서 바로 차이가 보이게)
  low: "#eef5ff",
  high: "#0a2766",
  saturation: 1,
};

/**
 * 테마는 모드마다 따로(사용자 결정 2026-11-27). 시세는 진할수록 비싼 곳, 살 수 있는 곳은 진할수록 예산 안 거래가 많은 곳이라
 * 뜻이 반대여서 같은 색을 쓰면 헷갈린다. 테마 창은 지금 보는 모드의 테마를 고친다.
 */
export type ThemeKind = "price" | "budget";
export const DEFAULT_BUDGET_THEME: MapTheme = { ...DEFAULT_THEME, preset: "green" };
const DEFAULTS: Record<ThemeKind, MapTheme> = { price: DEFAULT_THEME, budget: DEFAULT_BUDGET_THEME };
/** 테마 창에 보이는 색 체계(맨 앞이 기본) */
export const THEME_PRESETS: Record<ThemeKind, readonly RampKey[]> = { price: PRICE_RAMP_KEYS, budget: BUDGET_RAMP_KEYS };

// ── 색 변환(sRGB hex ↔ OKLab) ───────────────────────────────────────────
type Lab = [number, number, number];
type Rgb = [number, number, number];

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbToHex(rgb: Rgb): string {
  return `#${rgb
    .map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0"))
    .join("")}`;
}

export function hexToOklab(hex: string): Lab {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab → 선형 sRGB(범위 밖일 수 있음) */
function oklabToLinear([L, a, b]: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb: Rgb) => rgb.every((c) => c >= -1e-4 && c <= 1 + 1e-4);

/** OKLab → hex. 화면에 못 그리는 색이면 밝기·색상은 두고 선명함만 줄여 맞춘다 */
export function oklabToHex(lab: Lab): string {
  let rgb = oklabToLinear(lab);
  if (!inGamut(rgb)) {
    const [L, a, b] = lab;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklabToLinear([L, a * mid, b * mid]))) lo = mid;
      else hi = mid;
    }
    rgb = oklabToLinear([L, a * lo, b * lo]);
  }
  return rgbToHex(rgb.map(toGamma) as Rgb);
}

function withSaturation(hex: string, k: number): string {
  if (k === 1) return hex.toLowerCase();
  const [L, a, b] = hexToOklab(hex);
  return oklabToHex([L, a * k, b * k]);
}

/** 두 색 사이를 OKLab에서 고르게 n단계로 */
export function interpolate(low: string, high: string, n = STEPS): string[] {
  const p = hexToOklab(low);
  const q = hexToOklab(high);
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0 : i / (n - 1);
    return oklabToHex([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
  });
}

// ── 테마 → 칠할 색 ──────────────────────────────────────────────────────
/** 테마의 7단계 색(옅음=낮은 값 → 진함=높은 값). 지도·범례·단추 막대가 모두 이것만 쓴다 */
export function themeRamp(t: MapTheme): string[] {
  const base = t.preset === "custom" ? interpolate(t.low, t.high) : [...RAMPS[t.preset]];
  return base.map((c) => withSaturation(c, t.saturation));
}

/**
 * 살 수 있는 곳 4단계 색(예산 안 거래 비율 25% 미만·25%~·50%~·75%~, lib/budgetMap SHARE_STEPS): 테마 7단계의 1·3·4·6번째.
 * 가장 옅은 0번째는 쓰지 않는다(배경 지도와 붙어 보임). 기본 초록이면 2026-11-24부터 쓰던 4색과 같다
 */
export const BUDGET_STEP_INDEX = [1, 3, 4, 6] as const;
export function budgetSteps(t: MapTheme): string[] {
  const ramp = themeRamp(t);
  return BUDGET_STEP_INDEX.map((i) => ramp[i]);
}

/** 살 수 있는 곳 테마 안내(없으면 null): 색이 회색에 가까우면 "예산 안 거래 없음(회색)"과 구분이 안 된다 */
export function budgetThemeHint(t: MapTheme): string | null {
  const vivid = budgetSteps(t).some((c) => {
    const [, a, b] = hexToOklab(c);
    return Math.hypot(a, b) >= 0.04;
  });
  return vivid ? null : "회색에 가까워 '거래 없음' 칸과 헷갈려요.";
}

/**
 * 선택 테두리 색: 지도 색이 파랑 계열이면 파란 테두리가 묻혀서 오렌지로(가장 진한 단계의 색상으로 판단).
 * 색 구분 돕기(assist)면 지도 색과 상관없이 검정 한 가지(흰 테두리와 함께, lib/mapStyle selectionGlowPaint)
 */
export function themeSelectionColor(ramp: readonly string[], assist = false): string {
  if (assist) return SELECTION_ASSIST_COLOR;
  const [, a, b] = hexToOklab(ramp[ramp.length - 1]);
  const chroma = Math.hypot(a, b);
  const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  // OKLCH에서 파랑은 대략 220~290도. 회색에 가까우면(선명함이 작으면) 파랑으로 보지 않는다
  return chroma > 0.04 && hue >= 220 && hue <= 290 ? SELECTION_COLOR_ON_BLUE : SELECTION_COLOR;
}

/** 직접 고른 두 색에 대한 안내(없으면 null): 너무 비슷하거나, 낮은 값 색이 더 진할 때. 안내는 한 문장, 한 줄(사용자 요청 2026-11-27) */
export function customThemeHint(t: MapTheme): string | null {
  if (t.preset !== "custom") return null;
  const p = hexToOklab(t.low);
  const q = hexToOklab(t.high);
  if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.12) return "두 색이 비슷해 단계가 잘 구분되지 않아요.";
  if (p[0] < q[0]) return "낮은 값이 더 진하게 보여요.";
  return null;
}

// ── 저장(이 브라우저에만) ────────────────────────────────────────────────
const STORAGE_KEY: Record<ThemeKind, string> = { price: "hm.theme", budget: "hm.theme.budget" };
const OLD_RAMP_KEY = "hm.ramp"; // 예전엔 시세 색 체계 이름만 저장했다

/** 저장된 값을 믿지 않고 하나하나 확인해 테마로(이상한 값·그 모드에 없는 색 체계는 그 모드의 기본값으로) */
export function parseTheme(raw: unknown, kind: ThemeKind = "price"): MapTheme {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fallback = DEFAULTS[kind];
  const preset =
    o.preset === "custom" || (typeof o.preset === "string" && o.preset in RAMPS && THEME_PRESETS[kind].includes(o.preset as RampKey))
      ? (o.preset as ThemePreset)
      : fallback.preset;
  const sat = typeof o.saturation === "number" && Number.isFinite(o.saturation) ? o.saturation : 1;
  return {
    preset,
    low: isHex(o.low) ? o.low : fallback.low,
    high: isHex(o.high) ? o.high : fallback.high,
    saturation: Math.min(SATURATION.max, Math.max(SATURATION.min, sat)),
  };
}

export function loadTheme(kind: ThemeKind = "price"): MapTheme {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY[kind]);
    if (saved) return parseTheme(JSON.parse(saved), kind);
    if (kind === "budget") return DEFAULT_BUDGET_THEME;
    const old = window.localStorage.getItem(OLD_RAMP_KEY);
    return parseTheme({ preset: old }, kind);
  } catch {
    return DEFAULTS[kind];
  }
}

export function saveTheme(t: MapTheme, kind: ThemeKind = "price"): void {
  try {
    window.localStorage.setItem(STORAGE_KEY[kind], JSON.stringify(t));
  } catch {
    // 개인정보 보호 모드 등으로 저장이 막혀 있으면 이번 화면에서만 쓴다
  }
}

export const sameTheme = (a: MapTheme, b: MapTheme) =>
  a.preset === b.preset && a.low === b.low && a.high === b.high && a.saturation === b.saturation;
