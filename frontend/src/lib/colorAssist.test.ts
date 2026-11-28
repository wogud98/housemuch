import { describe, expect, it } from "vitest";

import { isLegacyCvd, resolveColorAssist } from "./colorAssist";

describe("색 구분 돕기 켬/끔", () => {
  it("저장값이 있으면 그대로(운영체제 설정보다 먼저)", () => {
    expect(resolveColorAssist("1", false)).toBe(true);
    expect(resolveColorAssist("0", true)).toBe(false);
  });

  it("저장값이 없으면 운영체제의 '대비 높이기'를 따른다", () => {
    expect(resolveColorAssist(null, true)).toBe(true);
    expect(resolveColorAssist(null, false)).toBe(false);
    expect(resolveColorAssist("이상한 값", true)).toBe(true);
  });

  it("예전 '색각 친화' 색 체계를 골라 둔 사람을 찾는다(이 기능으로 옮김)", () => {
    expect(isLegacyCvd(JSON.stringify({ preset: "cvd", saturation: 1 }), null)).toBe(true);
    expect(isLegacyCvd(null, "cvd")).toBe(true);
    expect(isLegacyCvd(JSON.stringify({ preset: "cobalt" }), null)).toBe(false);
    expect(isLegacyCvd("{깨진 JSON", null)).toBe(false);
    expect(isLegacyCvd("null", null)).toBe(false);
    expect(isLegacyCvd(null, null)).toBe(false);
  });
});
