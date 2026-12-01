/**
 * 오른쪽 버튼(또는 Ctrl+왼쪽 버튼) 끌기로 지도 방향·기울기 바꾸기(사용자 피드백 2026-12-01: 회전이 너무 빠르고,
 * 위아래로 움직이면 기울기가 거의 안 바뀌어 조작이 어렵다).
 * MapLibre 기본 처리기는 화면 가운데를 축으로 바퀴처럼 돌려 가운데 근처에서는 몇 픽셀에 수십 도가 돌고,
 * 회전 속도를 바꾸는 설정이 없어 직접 처리한다. 가로 이동 → 방향, 세로 이동 → 기울기(위로 끌면 더 기울어짐).
 */
export const ROTATE_DEG_PER_PX = 0.25; // MapLibre 기본 0.8
export const PITCH_DEG_PER_PX = 0.4; // MapLibre 기본 0.5. 기울기 범위가 넓어져(최대 72°) 조금 낮춤

export function rotateStep(dx: number, dy: number): { bearing: number; pitch: number } {
  return { bearing: dx * ROTATE_DEG_PER_PX, pitch: -dy * PITCH_DEG_PER_PX };
}

/** 방향·기울기 끌기를 시작하는 누름인가 */
export function isRotateDrag(e: { button: number; ctrlKey: boolean }): boolean {
  return e.button === 2 || (e.button === 0 && e.ctrlKey);
}
