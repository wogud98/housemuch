/**
 * 왼쪽 아래 범례와 아래 가운데 단추 줄(재리·홈·나침반·지도 표시·테마)이 겹치지 않게(사용자 보고 2026-11-26: 좁은 창에서 겹침).
 * 둘은 각자 자리에 고정돼 있어 창이 좁아지면 가로로 겹친다. 겹칠 때만 범례를 단추 줄 위로 올린다.
 * 위치(가로)는 올려도 바뀌지 않으므로 재고 → 올리고 → 다시 재도 결과가 같다(왔다 갔다 하지 않음).
 */
export type Box = { left: number; right: number; top: number; bottom: number };

export const DOCK_GAP_PX = 12;

/**
 * 범례를 얼마나 올려야 하는지(px). 단추 줄 전체가 아니라 단추 하나하나를 본다:
 * 가로로 실제 겹치는 단추들 중 가장 높은 것 위로만 gap만큼 띄운다(겹치지 않는 재리처럼 키 큰 것 때문에
 * 지나치게 올라가던 문제, 사용자 보고 2026-11-26). 하나도 안 겹치면 0.
 * legend.bottom은 올리기 전 자리 기준이다.
 */
export function legendLift(legend: Box, items: readonly Box[], gap = DOCK_GAP_PX): number {
  let lift = 0;
  for (const it of items) {
    const overlapX = legend.right + gap > it.left && legend.left - gap < it.right;
    if (overlapX) lift = Math.max(lift, legend.bottom - it.top + gap);
  }
  return Math.max(0, lift);
}
