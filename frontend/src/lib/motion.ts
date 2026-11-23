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
  slideMs: 450, // 패널 여닫기(SlidePresence, 내 예산 밀어 넣기)
  segMs: 300, // 선택 버튼 하이라이트 이동(SegIndicator)
} as const;

/** 감속(3차): 빠르게 출발해 부드럽게 멈춤. 손을 뗀 뒤 지도가 미끄러지다 멈출 때. */
export function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}

/**
 * 마우스로 지도를 다룰 때(사용자 요청 2026-11-23).
 * - 끄는 동안은 손을 그대로 따라가고(곡선을 넣으면 늦게 따라와 답답함), 손을 떼면 감속하며 미끄러지다 멈춘다
 * - 휠 한 칸에 바뀌는 확대 폭을 줄여 계단 없이 매끄럽게(휠 한 칸의 움직임은 MapLibre가 가속 후 감속으로 그린다)
 * - 더블클릭 확대는 가속 후 감속
 */
export const MOUSE_MOTION = {
  dragPan: { linearity: 0.25, easing: easeOutCubic, deceleration: 2000, maxSpeed: 1400 },
  wheelZoomRate: 1 / 600, // 기본 1/450보다 작게
  doubleClickMs: 400,
} as const;

/** 가속 후 감속(3차). 0→0, 0.5→0.5, 1→1, 양 끝 기울기 0. MapLibre easing 함수로 쓴다. */
export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}
