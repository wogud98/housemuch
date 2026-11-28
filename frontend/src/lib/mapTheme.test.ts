import { describe, expect, it } from "vitest";

import { RAMPS } from "./colors";
import { SELECTION_COLOR, SELECTION_COLOR_ON_BLUE } from "./mapStyle";
import {
  customThemeHint,
  DEFAULT_THEME,
  hexToOklab,
  interpolate,
  oklabToHex,
  parseTheme,
  themeRamp,
  themeSelectionColor,
} from "./mapTheme";

const chroma = (hex: string) => {
  const [, a, b] = hexToOklab(hex);
  return Math.hypot(a, b);
};

describe("지도 테마", () => {
  it("기본 색 체계 + 채도 100%는 원래 색 그대로", () => {
    expect(themeRamp({ ...DEFAULT_THEME, preset: "cobalt" })).toEqual([...RAMPS.cobalt]);
  });

  it("색 변환은 왕복해도 같은 색", () => {
    for (const c of ["#0a2766", "#fee838", "#eeeaea", "#000000", "#ffffff"]) expect(oklabToHex(hexToOklab(c))).toBe(c);
  });

  it("직접 고르기: 두 색이 양 끝이고 7단계, 밝기가 차례로 낮아진다", () => {
    const r = interpolate("#eef5ff", "#0a2766");
    expect(r).toHaveLength(7);
    expect([r[0], r[6]]).toEqual(["#eef5ff", "#0a2766"]);
    const L = r.map((c) => hexToOklab(c)[0]);
    expect(L.every((v, i) => i === 0 || v < L[i - 1])).toBe(true);
  });

  it("채도 0은 회색, 높이면 더 선명하되 화면에 그릴 수 있는 색", () => {
    const gray = themeRamp({ ...DEFAULT_THEME, preset: "amber", saturation: 0 });
    expect(gray.every((c) => chroma(c) < 0.002)).toBe(true);
    const vivid = themeRamp({ ...DEFAULT_THEME, preset: "amber", saturation: 2 });
    expect(chroma(vivid[3])).toBeGreaterThan(chroma(RAMPS.amber[3]));
    expect(vivid.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
  });

  it("파랑 계열이면 선택 테두리를 오렌지로, 회색·노랑 계열은 파랑 그대로", () => {
    expect(themeSelectionColor(RAMPS.cobalt)).toBe(SELECTION_COLOR_ON_BLUE);
    expect(themeSelectionColor(RAMPS.graphite)).toBe(SELECTION_COLOR);
    expect(themeSelectionColor(RAMPS.amber)).toBe(SELECTION_COLOR);
  });

  it("직접 고른 색 안내: 너무 비슷하거나 거꾸로일 때", () => {
    const t = { ...DEFAULT_THEME, preset: "custom" as const };
    expect(customThemeHint({ ...t, low: "#eef5ff", high: "#0a2766" })).toBeNull();
    expect(customThemeHint({ ...t, low: "#777777", high: "#7a7a7a" })).toMatch(/비슷/);
    expect(customThemeHint({ ...t, low: "#0a2766", high: "#eef5ff" })).toMatch(/더 진하게/);
  });

  it("저장된 값은 하나하나 확인한다(예전 색 이름 저장값도 이어받음)", () => {
    expect(parseTheme({ preset: "cobalt" }).preset).toBe("cobalt");
    expect(parseTheme({ preset: "없는색", low: "red", saturation: 99 })).toEqual({ ...DEFAULT_THEME, saturation: 2 });
    expect(parseTheme(null)).toEqual(DEFAULT_THEME);
  });

  it("예전에 저장한 '색각 친화'(목록에서 뺌)는 기본 색 체계로 연다(그 뜻은 색 구분 돕기로 옮김)", () => {
    expect(parseTheme({ preset: "cvd", saturation: 1.2 })).toEqual({ ...DEFAULT_THEME, saturation: 1.2 });
  });

  it("색 구분 돕기면 지도 색과 상관없이 검은 선택 테두리 한 가지", () => {
    expect(themeSelectionColor(RAMPS.cobalt, true)).toBe("#000000");
    expect(themeSelectionColor(RAMPS.graphite, true)).toBe("#000000");
    expect(themeSelectionColor(RAMPS.cobalt, false)).toBe(SELECTION_COLOR_ON_BLUE);
  });
});
