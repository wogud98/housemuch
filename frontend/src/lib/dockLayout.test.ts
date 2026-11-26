import { describe, expect, it } from "vitest";

import { legendLift } from "./dockLayout";

const legend = { left: 16, right: 336, top: 500, bottom: 768 };

describe("범례와 아래 단추 줄 겹침", () => {
  it("넓은 창: 가로로 떨어져 있으면 그대로", () => {
    expect(legendLift(legend, [{ left: 420, right: 860, top: 732, bottom: 776 }])).toBe(0);
  });

  it("좁은 창: 가로로 겹치면 단추 줄 위로 간격만큼 올린다", () => {
    // 범례 아래가 768, 단추 줄 위가 732 → 36 + 12
    expect(legendLift(legend, [{ left: 200, right: 640, top: 732, bottom: 776 }])).toBe(48);
  });

  it("간격 안쪽으로 붙어 있어도 겹친 것으로 본다", () => {
    expect(legendLift(legend, [{ left: 340, right: 700, top: 732, bottom: 776 }])).toBe(48);
  });

  it("겹치는 단추만 본다: 옆의 키 큰 재리 때문에 더 올라가지 않는다", () => {
    const jaeri = { left: 360, right: 450, top: 680, bottom: 776 }; // 범례 오른쪽 밖
    const home = { left: 300, right: 344, top: 732, bottom: 776 }; // 범례와 겹침
    expect(legendLift(legend, [jaeri, home])).toBe(48);
  });
});
