import { describe, expect, it } from "vitest";

import { formatArea } from "./areaUnit";

describe("면적 표기", () => {
  it("㎡ 그대로 또는 전용 평(반올림)", () => {
    expect(formatArea(85, "m2")).toBe("85㎡");
    expect(formatArea(85, "py")).toBe("26평");
    expect(formatArea(60, "py")).toBe("18평");
  });
});
