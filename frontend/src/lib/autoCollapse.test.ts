import { describe, expect, it } from "vitest";

import { INITIAL_COLLAPSE, onCompactChange, onUserToggle } from "./autoCollapse";

describe("범례 접힘", () => {
  it("사용자가 접은 범례는 패널을 열었다 닫아도 접힌 채(신고된 버그)", () => {
    let s = onUserToggle(true); // 큰 화면에서 접음
    s = onCompactChange(s, true); // 좁은 화면 + 패널 열림
    s = onCompactChange(s, false); // 패널 닫음
    expect(s.collapsed).toBe(true);
  });

  it("저절로 접은 것은 겹침이 풀리면 다시 펼친다", () => {
    let s = onCompactChange(INITIAL_COLLAPSE, true);
    expect(s.collapsed).toBe(true);
    s = onCompactChange(s, false);
    expect(s.collapsed).toBe(false);
  });

  it("저절로 접힌 뒤 사용자가 펼치면 그 선택을 지킨다", () => {
    let s = onCompactChange(INITIAL_COLLAPSE, true);
    s = onUserToggle(false);
    s = onCompactChange(s, false);
    expect(s.collapsed).toBe(false);
    s = onCompactChange(s, true); // 다시 겹치면 저절로 접음
    expect(s).toEqual({ collapsed: true, auto: true });
  });
});
