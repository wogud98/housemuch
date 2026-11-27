import { describe, expect, it } from "vitest";

import manifest from "./jaeriHats.json";
import { HAT_NAMES, jaeriSprite } from "./jaeriLook";

describe("재리 그림 고르기", () => {
  it("모자를 안 썼으면 basic, 쓴 모자의 그림과 크기", () => {
    expect(jaeriSprite(null, "tail_1").src).toBe("/assistant/hats/basic/tail_1.webp");
    const cap = jaeriSprite("cap", "think");
    expect(cap.src).toBe("/assistant/hats/cap/think.webp");
    expect(cap.size).toEqual((manifest as Record<string, Record<string, number[]>>).cap.think);
  });
  it("수박과 모자별 그림이 없는 자세는 지금 그림 그대로(크기는 부르는 쪽 규칙)", () => {
    expect(jaeriSprite("melon", "tail_1")).toEqual({ src: "/assistant/tail_1.webp", size: null });
    expect(jaeriSprite("cap", "desk")).toEqual({ src: "/assistant/desk.webp", size: null });
  });
  it("모자 이름과 그림 표가 같은 모자 목록", () => {
    const drawn = Object.keys(manifest).sort();
    const named = Object.keys(HAT_NAMES).filter((k) => k !== "melon").sort();
    expect(drawn).toEqual(named);
  });
});
