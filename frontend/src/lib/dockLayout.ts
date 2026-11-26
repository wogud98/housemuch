/**
 * 왼쪽 아래 범례와 아래 가운데 단추 줄(재리·홈·나침반·지도 표시·테마)이 겹치지 않게(사용자 보고 2026-11-26: 좁은 창에서 겹침).
 * 둘은 각자 자리에 고정돼 있어 창이 좁아지면 가로로 겹친다. 겹칠 때만 범례를 단추 줄 위로 올린다.
 * 위치(가로)는 올려도 바뀌지 않으므로 재고 → 올리고 → 다시 재도 결과가 같다(왔다 갔다 하지 않음).
 */
export type Box = { left: number; right: number; top: number; bottom: number };

export const DOCK_GAP_PX = 12;

/** 범례를 얼마나 올려야 하는지(px). 가로로 안 겹치면 0, 겹치면 단추 줄 위로 gap만큼 띄울 만큼 */
export function legendLift(legend: Box, dock: Box, gap = DOCK_GAP_PX): number {
  const overlapX = legend.right + gap > dock.left && legend.left - gap < dock.right;
  if (!overlapX) return 0;
  // legend.bottom은 올리기 전 자리 기준(호출하는 쪽이 지금 올린 만큼을 빼서 넘긴다)
  return Math.max(0, legend.bottom - dock.top + gap);
}
