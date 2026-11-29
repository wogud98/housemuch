/**
 * 재리 그림 고르기(옷장, specs/002): 쓴 모자 → 그림 주소와 화면 크기. 지도 위 재리·상담 창·옷장이 이 한 곳을 쓴다.
 * - 모자별 그림(public/assistant/hats/<모자>/*.webp)과 화면 크기 표(jaeriHats.json)는 scripts/jaeri/cut_hats.py가 만든다.
 * - 수박(melon)과, 모자별 그림이 아직 없는 자세(앉기·책상·책 읽기·종이 들기, 사용자 결정 2026-11-28)는 지금 그림 그대로.
 * - 모자를 안 썼으면 basic(모자 없음)이 기본 재리(사용자 결정 2026-11-27).
 */
import manifest from "@/lib/jaeriHats.json";

export type HatKey = "basic" | "melon" | "cap" | "sunvisor" | "rabbit" | "santa" | "fedora" | "witch" | "devil";

export const HAT_NAMES: Record<HatKey, string> = {
  basic: "모자 없음",
  melon: "수박 모자",
  cap: "야구 모자",
  sunvisor: "선바이저",
  rabbit: "토끼 모자",
  santa: "산타 모자",
  fedora: "페도라",
  witch: "마녀 모자",
  devil: "악마 모자",
};

/**
 * 손 흔드는 그림(wave)에서 모자 쓴 얼굴 자리(사용자 요청 2026-11-28: 재리 옆 모자 고르기는 몸통 없이 얼굴만, 모자가 잘 보이게).
 * [왼쪽, 위, 가로, 세로], 모두 그림 가로를 1로 본 비율(그림마다 세로 비율이 달라도 가로 하나로 자리를 잡는다).
 * 수박은 모자별 그림이 없어 기본 그림(/assistant/wave.webp) 기준. 캡·토끼는 그림 맨 위의 작은 점을 피해 조금 아래에서 시작
 */
export const HAT_FACE: Record<HatKey, readonly [number, number, number, number]> = {
  basic: [0.2, 0, 0.6, 0.52],
  melon: [0.2, 0, 0.6, 0.53],
  cap: [0.2, 0.03, 0.65, 0.51],
  sunvisor: [0.2, 0, 0.62, 0.54],
  rabbit: [0.18, 0.04, 0.62, 0.58],
  santa: [0.08, 0, 0.72, 0.57],
  fedora: [0.06, 0, 0.88, 0.6],
  witch: [0.06, 0, 0.87, 0.64],
  devil: [0.22, 0, 0.6, 0.52],
};

// JSON은 [가로, 세로] 숫자 배열(스크립트가 만든 것)
const SIZES: Record<string, Record<string, readonly number[]>> = manifest;

/** 그림 이름(놀이 그림·자세) → 주소와 화면 크기(css px, 창 배율 1). size null = 부르는 쪽의 지금 크기 규칙을 쓴다 */
export function jaeriSprite(hat: string | null, name: string): { src: string; size: readonly [number, number] | null } {
  const h = hat ?? "basic";
  const size = SIZES[h]?.[name];
  return size
    ? { src: `/assistant/hats/${h}/${name}.webp`, size: [size[0], size[1]] }
    : { src: `/assistant/${name}.webp`, size: null };
}
