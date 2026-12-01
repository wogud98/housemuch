import { describe, expect, it } from "vitest";

import { miniMapVisible } from "@/lib/miniMap";

// 사용자 피드백 2026-12-01: 오른쪽 패널과 미니맵이 함께 있으면 지도를 너무 많이 가린다 → 패널이 열리면 미니맵을 숨김
describe("miniMapVisible 오른쪽 패널", () => {
  it("3D 단계여도 오른쪽 패널이 열려 있으면 숨긴다", () => {
    expect(miniMapVisible("complex", false, true)).toBe(false);
  });

  it("패널을 닫으면 다시 보인다", () => {
    expect(miniMapVisible("complex", false, false)).toBe(true);
  });
});
