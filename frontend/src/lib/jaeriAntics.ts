/**
 * 재리 혼자 놀기·몸무게(사용자 요청 2026-11-26). 순수 함수만 둔다(시각·난수·화면 크기를 받아 결과를 돌려줌) → 테스트.
 * - 깨어 있고 한가할 때 4~9초마다: 꼬리 흔들기·걷기(자주), 그루밍, "냥"
 * - 걷기: 화면 아무 곳으로(사선 포함) 걸어갔다가 제자리로 돌아온다
 * - 츄르를 많이 먹으면(CHUBBY_AT번) 통통해지고, 통통할 때는 츄르를 못 준다. 놀아 주면 살이 빠진다(한 번에 1씩, 0이 되면 날씬)
 * 그림: public/assistant/*.webp — 사용자가 만든 시트를 잘라 기존 재리와 모자 폭(145px)을 맞췄다(배율 같음).
 */

export type AnticSprite =
  | "walk_1"
  | "walk_2"
  | "walk_3"
  | "walk_4"
  | "groom_1"
  | "groom_2"
  | "groom_3"
  | "tail_1"
  | "tail_2"
  | "tail_3"
  | "chubby_1"
  | "chubby_tail_1"
  | "chubby_tail_2"
  | "chubby_tail_3";

/** 그림 픽셀 크기(가로, 세로). 모두 같은 배율이라 화면 크기 = 픽셀 × SPRITE_SCALE × 창 배율 */
export const SPRITE_PX: Record<AnticSprite, readonly [number, number]> = {
  walk_1: [384, 285],
  walk_2: [384, 285],
  walk_3: [384, 285],
  walk_4: [384, 285],
  groom_1: [252, 279],
  groom_2: [252, 279],
  groom_3: [252, 279],
  tail_1: [346, 288],
  tail_2: [346, 288],
  tail_3: [346, 288], // 꼬리 잔상이 그려진 그림(사용자 결정 2026-11-26: 그대로 씀)
  chubby_1: [276, 284],
  chubby_tail_1: [276, 284],
  chubby_tail_2: [276, 284],
  chubby_tail_3: [276, 284],
};
/** 앉은 재리(sit.webp, 높이 320px)를 110px로 보여 주는 것과 같은 배율 */
export const SPRITE_SCALE = 110 / 320;
export const ANTIC_SPRITES = Object.keys(SPRITE_PX) as AnticSprite[];
/** 통통할 때 평소(앉은) 그림: 눈 뜬 그림(사용자 결정 2026-11-27, chubby_tail_1은 눈을 감고 있어 꼬리 흔들 때 깜빡임으로만 쓴다) */
export const FAT_REST: AnticSprite = "chubby_tail_2";
/**
 * 깨어 앉아 있을 때 평소 그림(2026-11-26 점검: 예전 앉은 그림 sit.webp와 새 그림은 몸 비율이 달라 놀이를 시작·끝낼 때마다
 * 크기가 튀었다 → 깨어 있는 동안은 새 그림 묶음만 쓴다. sit.webp는 상담 답 옆 등 다른 곳에만)
 */
export const SLIM_REST: AnticSprite = "tail_1";

/** 깨어 앉아 있을 때 보일 그림(놀이 그림이 있으면 그것, 아니면 몸무게에 맞는 평소 그림) */
export function restSprite(frame: AnticSprite | null, fat: boolean): AnticSprite {
  return frame ?? (fat ? FAT_REST : SLIM_REST);
}

// ── 말 ─────────────────────────────────────────────────────────────
/** 상황마다 여러 문장 중 하나(사용자 요청 2026-11-26) */
export const LINES = {
  idle: ["냥", "냥냥~", "냐앙", "오늘 집값은 어떨까냥", "지도 구경 재밌다냥", "심심하다냥…", "궁금한 거 물어봐도 된다냥"],
  idleChubby: ["배부르다냥…", "움직이기 귀찮다냥", "놀아 주면 살 빠질 것 같다냥", "츄르는 이제 그만…"],
  churu: ["냠냠… 츄르 최고다냥!", "이 맛이다냥!", "하나 더 줘도 된다냥", "츄르는 사랑이다냥"],
  becameChubby: ["너무 많이 먹었다냥… 배가 빵빵하다냥", "으… 몸이 무거워졌다냥"],
  play: ["냥냥! 잡았다냥!", "한 번 더 한 번 더!", "놓치지 않는다냥!", "신난다냥!"],
  playChubby: ["헥헥… 운동 중이다냥!", "조금 가벼워진 것 같다냥", "땀 난다냥…"],
  slimmed: ["다시 날씬해졌다냥!", "몸이 가볍다냥~"],
  full: ["배불러서 더는 못 먹겠다냥…"],
} as const;

export function pickLine(lines: readonly string[], r: number): string {
  return lines[Math.min(lines.length - 1, Math.floor(r * lines.length))];
}

// ── 몸무게 ──────────────────────────────────────────────────────────
export const CHUBBY_AT = 3; // 츄르를 이만큼 먹으면 통통
export interface Weight {
  churu: number; // 먹은 츄르(놀아 주면 1씩 준다)
  chubby: boolean;
}
export const SLIM: Weight = { churu: 0, chubby: false };

/** 츄르 주기. 통통하면 못 먹는다(ok=false) */
export function feed(w: Weight): { weight: Weight; ok: boolean; becameChubby: boolean } {
  if (w.chubby) return { weight: w, ok: false, becameChubby: false };
  const churu = w.churu + 1;
  const chubby = churu >= CHUBBY_AT;
  return { weight: { churu, chubby }, ok: true, becameChubby: chubby };
}

/** 놀아 주기: 1씩 빠진다. 통통하던 재리가 0이 되면 날씬 */
export function exercise(w: Weight): { weight: Weight; slimmed: boolean } {
  const churu = Math.max(0, w.churu - 1);
  const chubby = w.chubby && churu > 0;
  return { weight: { churu, chubby }, slimmed: w.chubby && !chubby };
}

export function parseWeight(raw: unknown): Weight {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const churu = typeof o.churu === "number" && Number.isFinite(o.churu) ? Math.max(0, Math.min(CHUBBY_AT, Math.floor(o.churu))) : 0;
  return { churu, chubby: o.chubby === true && churu > 0 };
}

// ── 혼자 놀기 ───────────────────────────────────────────────────────
export type Antic = "tail" | "groom" | "walk" | "meow";

/** 다음 놀이까지(무작위 4~9초, 사용자 요청: 더 자주) */
export function nextGapMs(r: number): number {
  return 4_000 + Math.floor(r * 5_000);
}

/** 무엇을 할지(r: 0~1). 꼬리·걷기를 자주. 통통할 때는 걷지 않는다(배불러서) */
export function pickAntic(r: number, fat: boolean): Antic {
  if (fat) return r < 0.55 ? "tail" : r < 0.8 ? "groom" : "meow";
  if (r < 0.4) return "tail";
  if (r < 0.75) return "walk";
  if (r < 0.9) return "groom";
  return "meow";
}

/** 걷기 계획: 제자리에서 목표까지 화면 px(오른쪽·아래가 +) */
export interface WalkPlan {
  dx: number;
  dy: number;
}
type Box = { left: number; top: number; width: number; height: number };

const WALK_SPEED = 0.11; // px/ms(초당 110px)
const TOP_MARGIN = 96; // 위쪽 막대(검색·단추) 아래로만
const SIDE_MARGIN = 16;

/** 화면 안 아무 곳(사선 포함)으로. home=재리의 지금 자리, view=창 크기. 너무 가까우면 화면 반대편 쪽으로 */
export function pickWalkTarget(r1: number, r2: number, home: Box, view: { width: number; height: number }): WalkPlan {
  const maxX = Math.max(SIDE_MARGIN, view.width - home.width - SIDE_MARGIN);
  const maxY = Math.max(TOP_MARGIN, view.height - home.height - SIDE_MARGIN);
  let left = SIDE_MARGIN + r1 * (maxX - SIDE_MARGIN);
  let top = TOP_MARGIN + r2 * (maxY - TOP_MARGIN);
  if (Math.hypot(left - home.left, top - home.top) < 120) {
    left = home.left < view.width / 2 ? maxX : SIDE_MARGIN;
    top = TOP_MARGIN + (maxY - TOP_MARGIN) * 0.5;
  }
  return { dx: Math.round(left - home.left), dy: Math.round(top - home.top) };
}

function walkLegMs(p: WalkPlan): number {
  return Math.min(7000, Math.max(1200, Math.hypot(p.dx, p.dy) / WALK_SPEED));
}

const FIXED_MS: Record<Exclude<Antic, "walk">, number> = { tail: 3200, groom: 3200, meow: 2200 };
const PAUSE_MS = 500;

/** 놀이 하나의 길이(걷기는 거리에 따라) */
export function anticDuration(a: Antic, plan: WalkPlan | null): number {
  if (a !== "walk") return FIXED_MS[a];
  return 2 * walkLegMs(plan ?? { dx: 0, dy: 0 }) + 2 * PAUSE_MS;
}

export interface AnticFrame {
  sprite: AnticSprite | null; // null이면 평소 그림
  x: number; // 제자리에서 옮긴 거리(화면 px)
  y: number;
  flip: boolean; // 좌우 뒤집기(걷기 그림은 오른쪽을 보고 있어 왼쪽으로 갈 때 뒤집는다)
  say: string | null;
}

const WALK_FRAME_MS = 140;
const cycle = <T,>(frames: readonly T[], t: number, ms: number): T => frames[Math.floor(t / ms) % frames.length];

/** 놀이 시작 뒤 t밀리초의 모습. r: 말 고르기 난수, plan: 걷기 목표 */
export function anticFrame(a: Antic, t: number, fat: boolean, r = 0, plan: WalkPlan | null = null): AnticFrame {
  const still = { x: 0, y: 0, flip: false, say: null };
  if (a === "tail") {
    const frames: AnticSprite[] = fat
      ? ["chubby_tail_1", "chubby_tail_2", "chubby_tail_3", "chubby_tail_2"]
      : ["tail_1", "tail_3", "tail_2", "tail_3"];
    return { ...still, sprite: cycle(frames, t, 320) };
  }
  if (a === "groom") {
    const frames: AnticSprite[] = fat ? ["chubby_1", "chubby_tail_1"] : ["groom_1", "groom_2", "groom_3", "groom_2", "groom_3"];
    return { ...still, sprite: cycle(frames, t, fat ? 600 : 450) };
  }
  if (a === "meow") {
    return { ...still, sprite: fat ? FAT_REST : null, say: pickLine(fat ? LINES.idleChubby : LINES.idle, r) };
  }
  // 걷기: 목표까지 → 잠깐 멈칫(돌아설 쪽을 봄) → 제자리로 → 앉기
  const p = plan ?? { dx: 0, dy: 0 };
  const leg = walkLegMs(p);
  const walk: AnticSprite[] = ["walk_1", "walk_2", "walk_3", "walk_4"];
  if (t < leg) {
    const u = t / leg;
    return { sprite: cycle(walk, t, WALK_FRAME_MS), x: p.dx * u, y: p.dy * u, flip: p.dx < 0, say: null };
  }
  if (t < leg + PAUSE_MS) return { sprite: "walk_2", x: p.dx, y: p.dy, flip: p.dx > 0, say: null };
  if (t < 2 * leg + PAUSE_MS) {
    const u = (t - leg - PAUSE_MS) / leg;
    return { sprite: cycle(walk, t, WALK_FRAME_MS), x: p.dx * (1 - u), y: p.dy * (1 - u), flip: p.dx > 0, say: null };
  }
  return { ...still, sprite: null };
}
