/**
 * 지도 무늬 이미지를 코드로 만든다(외부 이미지 파일 없이). MapLibre의 map.addImage에 넣어 fill-pattern으로 쓴다.
 * - stripePattern: "데이터 부족" 빗금(늘 켜짐)
 * - 색 구분 돕기(lib/colorAssist) 무늬: 점·빗금·엇갈린 선. 같은 모양 정의(PATTERN_TILES)를 지도 이미지(patternImage)와
 *   범례·단추의 CSS 바탕(swatchStyle, SVG)이 함께 쓴다 — 지도와 범례의 무늬가 늘 같다
 */
export function stripePattern(color: string, size = 8): { width: number; height: number; data: Uint8Array } {
  const data = new Uint8Array(size * size * 4);
  const [r, g, b] = hexToRgb(color);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 오른쪽 위로 올라가는 대각선(x + y가 size의 배수 근처)만 칠한다. 이어 붙이면 끊김 없는 빗금이 된다.
      const on = (x + y) % size === 0 || (x + y + 1) % size === 0;
      const i = (y * size + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = on ? 170 : 0;
    }
  }
  return { width: size, height: size, data };
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// ── 색 구분 돕기 무늬 ────────────────────────────────────────────────────
export type PatternKind = "dots" | "hatch" | "cross";
/** 무늬 = 모양 + 무늬 색(ink) + 무늬 진하기(alpha). 바탕은 칠한 색(그 아래 fill-color 또는 CSS 바탕색) */
export interface PatternFill {
  kind: PatternKind;
  ink: string;
  alpha: number;
}
/** 범례·단추 칸 하나: 바탕색 + (있으면) 무늬 */
export interface SwatchFill {
  color: string;
  pattern?: PatternFill | null;
}

type Shape = { t: "dot"; x: number; y: number; r: number } | { t: "line"; x1: number; y1: number; x2: number; y2: number; w: number };

/**
 * "/" 방향 대각선 x + y = 0, s, 2s(칸 밖으로 1px씩 넘게). 가운데 한 줄 + 두 모서리 조각이라 이어 붙이면 끊기지 않는다
 */
const slash = (s: number, w: number): Shape[] =>
  [0, s, 2 * s].map((c) => ({ t: "line", x1: c - s - 1, y1: s + 1, x2: c + 1, y2: -1, w }));
/** "\" 방향 대각선 y − x = −s, 0, s */
const backslash = (s: number, w: number): Shape[] =>
  [-s, 0, s].map((c) => ({ t: "line", x1: -1, y1: c - 1, x2: s + 1, y2: c + s + 1, w }));

/** 무늬 한 칸(CSS px). 지도에서는 이 칸을 반복해 깐다 */
export const PATTERN_TILES: Record<PatternKind, { size: number; shapes: readonly Shape[] }> = {
  // 엇갈린 점 두 개(바둑판보다 고르게 보인다)
  dots: {
    size: 6,
    shapes: [
      { t: "dot", x: 1.5, y: 1.5, r: 1 },
      { t: "dot", x: 4.5, y: 4.5, r: 1 },
    ],
  },
  hatch: { size: 6, shapes: slash(6, 1.4) },
  // 엇갈린 선: 두 방향 대각선
  cross: { size: 8, shapes: [...slash(8, 1.3), ...backslash(8, 1.3)] },
};

function inside(s: Shape, x: number, y: number): boolean {
  if (s.t === "dot") return (x - s.x) ** 2 + (y - s.y) ** 2 <= s.r * s.r;
  // 선분까지 거리 ≤ 굵기 절반
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const k = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy)));
  return (x - (s.x1 + k * dx)) ** 2 + (y - (s.y1 + k * dy)) ** 2 <= (s.w / 2) ** 2;
}

const SUB = 4; // 화소 하나를 4×4로 나눠 덮인 비율만큼 칠한다(가장자리가 부드럽게)

type TileImage = { width: number; height: number; data: Uint8Array; pixelRatio: number };
const SOLID_TILE = 4; // 무늬 없는 칠(바탕색만)의 칸 크기

/**
 * 칸 하나를 화소로 그린다. bg가 있으면 그 색 위에 무늬를 섞어 불투명하게, 없으면 바탕 투명.
 * pixelRatio = 화면 화소 비율(레티나 2): 그만큼 촘촘히 그리고 addImage에 같은 값을 넘긴다.
 * 칸 폭이 정수 화소가 되게 반올림하고, 실제 비율(pixelRatio)을 함께 돌려준다(이어 붙인 자리가 어긋나지 않게).
 */
function rasterTile(p: PatternFill | null, bg: string | null, pixelRatio: number): TileImage {
  const tile = p ? PATTERN_TILES[p.kind] : { size: SOLID_TILE, shapes: [] };
  const px = Math.max(1, Math.round(tile.size * pixelRatio));
  const scale = px / tile.size;
  const ink = hexToRgb(p?.ink ?? "#000000");
  const base = bg ? hexToRgb(bg) : null;
  const data = new Uint8Array(px * px * 4);
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      let hit = 0;
      for (let sy = 0; sy < SUB; sy++) {
        for (let sx = 0; sx < SUB; sx++) {
          const cx = (x + (sx + 0.5) / SUB) / scale;
          const cy = (y + (sy + 0.5) / SUB) / scale;
          if (tile.shapes.some((s) => inside(s, cx, cy))) hit += 1;
        }
      }
      const a = (hit / (SUB * SUB)) * (p?.alpha ?? 0); // 무늬가 덮은 정도
      const i = (y * px + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] = base ? Math.round(base[c] * (1 - a) + ink[c] * a) : ink[c];
      data[i + 3] = base ? 255 : Math.round(a * 255);
    }
  }
  return { width: px, height: px, data, pixelRatio: scale };
}

/** 무늬만(바탕 투명): 아래 레이어가 칠한 색 위에 덮는다(살 수 있는 곳 "없음" 점무늬) */
export const patternImage = (p: PatternFill, pixelRatio = 1): TileImage => rasterTile(p, null, pixelRatio);

/**
 * 바탕색 + 무늬를 한 장에(불투명): 겹치는 도형(정비구역 안의 정비구역)도 도형마다 제 색·제 무늬로 그려지게.
 * 무늬를 따로 위에 덮으면 아래 도형의 무늬가 위 도형 색 위에 비쳐 섞였다(헤드리스 캡처로 확인, 2026-11-28)
 */
export const fillImage = (f: SwatchFill, pixelRatio = 1): TileImage => rasterTile(f.pattern ?? null, f.color, pixelRatio);

/** 지도에 등록할 이미지 이름(같은 무늬·칠은 한 번만 등록) */
export const patternImageId = (p: PatternFill) => `hm-pat-${p.kind}-${p.ink.replace("#", "")}-${Math.round(p.alpha * 100)}`;
export const fillImageId = (f: SwatchFill) =>
  `hm-tile-${f.color.replace("#", "")}${f.pattern ? `-${patternImageId(f.pattern).replace("hm-pat-", "")}` : ""}`;

/** 같은 무늬 한 칸을 SVG로(범례·단추의 CSS 바탕용, 화면 배율과 상관없이 또렷하다) */
export function patternSvg(p: PatternFill): string {
  const { size, shapes } = PATTERN_TILES[p.kind];
  const body = shapes
    .map((s) =>
      s.t === "dot"
        ? `<circle cx='${s.x}' cy='${s.y}' r='${s.r}'/>`
        : `<line x1='${s.x1}' y1='${s.y1}' x2='${s.x2}' y2='${s.y2}' stroke-width='${s.w}'/>`,
    )
    .join("");
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><g fill='${p.ink}' stroke='${p.ink}' stroke-linecap='round' opacity='${p.alpha}'>${body}</g></svg>`;
}

/** 범례·단추 칸의 CSS: 바탕색 + 무늬(지도와 같은 칸 크기로 반복) */
export function swatchStyle(f: SwatchFill): { backgroundColor: string; backgroundImage?: string; backgroundSize?: string } {
  if (!f.pattern) return { backgroundColor: f.color };
  const size = PATTERN_TILES[f.pattern.kind].size;
  return {
    backgroundColor: f.color,
    backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(patternSvg(f.pattern))}")`,
    backgroundSize: `${size}px ${size}px`,
  };
}
