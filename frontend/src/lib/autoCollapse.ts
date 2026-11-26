/**
 * 범례 접힘 상태(순수 함수, 2026-11-26 버그 수정).
 * 사용자가 직접 접거나 편 것은 그대로 지키고, 좁은 화면에서 패널과 겹쳐 "저절로" 접은 것만 겹침이 풀리면 되돌린다.
 * (예전: 큰 화면에서 접어 둔 범례가 좁은 화면에서 패널을 열었다 닫으면 펼쳐져 있었다)
 */
export interface CollapseState {
  collapsed: boolean;
  auto: boolean; // 지금 접힌 것이 저절로 접은 것인가
}

export const INITIAL_COLLAPSE: CollapseState = { collapsed: false, auto: false };

/** 겹침(compact)이 바뀌었을 때 */
export function onCompactChange(s: CollapseState, compact: boolean): CollapseState {
  if (compact) return s.collapsed ? s : { collapsed: true, auto: true };
  return s.auto ? { collapsed: false, auto: false } : s;
}

/** 사용자가 접기·펼치기 단추를 눌렀을 때: 그 뒤로는 사용자의 선택 */
export function onUserToggle(collapsed: boolean): CollapseState {
  return { collapsed, auto: false };
}
