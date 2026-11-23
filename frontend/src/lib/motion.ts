/**
 * 움직임 곡선 한곳 모음(애플 HIG 방식). CSS(globals.css의 --hm-ease-*)와 지도 카메라가 같은 곡선을 쓴다.
 * - 나타날 때: 감속(ease-out) — 빠르게 나와 부드럽게 멈춤
 * - 사라질 때: 가속(ease-in) — 천천히 출발해 빠르게 빠짐(짧게)
 * - 자리·방향을 옮길 때(지도 이동, 북쪽으로 되돌리기): 가속 후 감속(ease-in-out)
 */
export const MOTION = {
  enterMs: 450,
  exitMs: 220,
  moveMs: 800,
} as const;

/** 가속 후 감속(3차). 0→0, 0.5→0.5, 1→1, 양 끝 기울기 0. MapLibre easing 함수로 쓴다. */
export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}
