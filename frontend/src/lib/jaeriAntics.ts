/**
 * 재리 혼자 노는 동작(사용자 요청 2026-11-26): 깨어 있고 한가할 때 가끔 꼬리 흔들기·그루밍·잠깐 걸어갔다 오기·"냥".
 * 츄르를 먹으면 한동안 통통한 재리(통통 그림으로 꼬리·그루밍, 걷지는 않음).
 * 그림: public/assistant/*.webp — 사용자가 만든 시트를 잘라 기존 재리와 모자 폭(145px)을 맞췄다(배율 같음).
 * 순수 함수만 둔다(시각 t를 받아 그 순간의 그림·위치를 돌려줌) → 테스트로 확인.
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

export type Antic = "tail" | "groom" | "walk" | "meow";
export const ANTIC_MS: Record<Antic, number> = { tail: 2800, groom: 3200, walk: 5600, meow: 1800 };

/** 츄르를 먹고 통통한 시간 */
export const FAT_MS = 10 * 60_000;
/** 한 번 놀고 나서 다음까지 기다리는 시간(무작위 9~20초) */
export function nextGapMs(r: number): number {
  return 9_000 + Math.floor(r * 11_000);
}

/** 무엇을 할지(r: 0~1 난수). 통통할 때는 걷지 않는다(배불러서) */
export function pickAntic(r: number, fat: boolean): Antic {
  if (fat) return r < 0.5 ? "tail" : r < 0.8 ? "groom" : "meow";
  if (r < 0.35) return "tail";
  if (r < 0.6) return "groom";
  if (r < 0.85) return "walk";
  return "meow";
}

export interface AnticFrame {
  sprite: AnticSprite | null; // null이면 평소 그림(앉은 재리)
  x: number; // 가로 이동(px, 창 배율 1 기준, 왼쪽이 음수)
  flip: boolean; // 좌우 뒤집기(걷기 그림은 오른쪽을 보고 있어 왼쪽으로 갈 때 뒤집는다)
  say: string | null; // 말풍선
}

const WALK_PX = 110; // 왼쪽으로 걸어갔다 돌아오는 거리
const WALK_FRAME_MS = 150;
const cycle = <T,>(frames: readonly T[], t: number, ms: number): T => frames[Math.floor(t / ms) % frames.length];

/** 놀이 시작 뒤 t밀리초의 모습 */
export function anticFrame(a: Antic, t: number, fat: boolean, r = 0): AnticFrame {
  const still = { x: 0, flip: false, say: null };
  if (a === "tail") {
    const frames: AnticSprite[] = fat
      ? ["chubby_tail_1", "chubby_tail_2", "chubby_tail_3", "chubby_tail_2"]
      : ["tail_1", "tail_3", "tail_2", "tail_3"];
    return { ...still, sprite: cycle(frames, t, 350) };
  }
  if (a === "groom") {
    const frames: AnticSprite[] = fat ? ["chubby_1", "chubby_tail_1"] : ["groom_1", "groom_2", "groom_3", "groom_2", "groom_3"];
    return { ...still, sprite: cycle(frames, t, fat ? 600 : 450) };
  }
  if (a === "meow") {
    const lines = fat ? ["배부르다냥…", "츄르 또 줘냥"] : ["냥", "냥냥~", "냐앙"];
    return { ...still, sprite: fat ? "chubby_tail_1" : null, say: lines[Math.floor(r * lines.length) % lines.length] };
  }
  // 걷기: 왼쪽으로 2.4초 → 0.4초 멈칫 → 돌아오기 2.4초 → 0.4초 앉기
  const walk: AnticSprite[] = ["walk_1", "walk_2", "walk_3", "walk_4"];
  const leg = 2400;
  if (t < leg) return { sprite: cycle(walk, t, WALK_FRAME_MS), x: -WALK_PX * (t / leg), flip: true, say: null };
  if (t < leg + 400) return { sprite: "walk_2", x: -WALK_PX, flip: false, say: null };
  if (t < 2 * leg + 400) {
    const u = (t - leg - 400) / leg;
    return { sprite: cycle(walk, t, WALK_FRAME_MS), x: -WALK_PX * (1 - u), flip: false, say: null };
  }
  return { ...still, sprite: null };
}

/** 통통할 때 평소(앉은) 그림 */
export const FAT_REST: AnticSprite = "chubby_tail_1";
