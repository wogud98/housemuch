/**
 * 커서 크기 조절(사용자 결정 2026-11-24, 지도 설정의 슬라이더). CSS로는 커서 그림 크기를 바꿀 수 없어서,
 * 커서 SVG의 width·height를 바꾼 그림을 data URL로 만들어 globals.css의 커서 변수(--hm-cursor…)를 덮어쓴다.
 * 클릭 점(hotspot)도 같은 비율로 옮긴다. 브라우저는 128px보다 큰 커서를 무시하므로 2배(64px)까지만.
 */

export const CURSOR_SCALE_MIN = 0.75;
export const CURSOR_SCALE_MAX = 2;
const BASE = 32;

const CURSORS = [
  { name: "arrow", cssVar: "--hm-cursor", hot: [5, 3], fallback: "auto" },
  { name: "pointer", cssVar: "--hm-cursor-pointer", hot: [4, 2], fallback: "pointer" },
  { name: "grab", cssVar: "--hm-cursor-grab", hot: [16, 16], fallback: "grab" },
  { name: "grabbing", cssVar: "--hm-cursor-grabbing", hot: [16, 18], fallback: "grabbing" },
] as const;

export function clampCursorScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(Math.max(scale, CURSOR_SCALE_MIN), CURSOR_SCALE_MAX);
}

/** 32px 커서 SVG 글 → 크기를 바꾼 CSS cursor 값 */
export function scaledCursorValue(svg: string, scale: number, hot: readonly [number, number], fallback: string): string {
  const px = Math.round(BASE * clampCursorScale(scale));
  const resized = svg.replace(/width="32" height="32"/, `width="${px}" height="${px}"`);
  const url = `data:image/svg+xml,${encodeURIComponent(resized)}`;
  const k = px / BASE;
  return `url("${url}") ${Math.round(hot[0] * k)} ${Math.round(hot[1] * k)}, ${fallback}`;
}

let sources: Promise<string[]> | null = null;

/** 커서 크기를 바꾼다. 1이면 globals.css의 기본 값으로 되돌린다 */
export async function applyCursorScale(scale: number): Promise<void> {
  const root = document.documentElement;
  if (clampCursorScale(scale) === 1) {
    for (const c of CURSORS) root.style.removeProperty(c.cssVar);
    return;
  }
  sources ??= Promise.all(CURSORS.map((c) => fetch(`/cursors/${c.name}.svg`).then((r) => r.text())));
  const svgs = await sources;
  CURSORS.forEach((c, i) => root.style.setProperty(c.cssVar, scaledCursorValue(svgs[i], scale, c.hot, c.fallback)));
}

const STORAGE_KEY = "hm.cursorScale";

export function loadCursorScale(): number {
  try {
    return clampCursorScale(Number(window.localStorage.getItem(STORAGE_KEY) ?? "1"));
  } catch {
    return 1;
  }
}

export function saveCursorScale(scale: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(clampCursorScale(scale)));
  } catch {
    // 저장소를 못 쓰면 이번 화면에서만
  }
}
