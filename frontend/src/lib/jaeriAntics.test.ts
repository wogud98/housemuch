import { describe, expect, it } from "vitest";

import { ANTIC_MS, ANTIC_SPRITES, anticFrame, nextGapMs, pickAntic, SPRITE_PX } from "./jaeriAntics";

describe("재리 혼자 놀기", () => {
  it("통통할 때는 걷지 않는다", () => {
    for (let r = 0; r < 1; r += 0.05) expect(pickAntic(r, true)).not.toBe("walk");
    expect(pickAntic(0.7, false)).toBe("walk");
  });

  it("걷기: 왼쪽으로 갔다가(뒤집힘) 제자리로 돌아온다", () => {
    const go = anticFrame("walk", 1200, false);
    expect(go.flip).toBe(true);
    expect(go.x).toBeLessThan(0);
    const back = anticFrame("walk", 4000, false);
    expect(back.flip).toBe(false);
    expect(back.x).toBeGreaterThan(go.x - 200);
    const end = anticFrame("walk", ANTIC_MS.walk - 1, false);
    expect(end).toEqual({ sprite: null, x: 0, flip: false, say: null });
  });

  it("꼬리·그루밍은 제자리에서 그림만 바뀐다(통통하면 통통 그림)", () => {
    const frames = new Set([0, 400, 800, 1200].map((t) => anticFrame("tail", t, false).sprite));
    expect(frames).toEqual(new Set(["tail_1", "tail_2", "tail_3"]));
    expect(anticFrame("groom", 0, true).sprite).toBe("chubby_1");
    expect(anticFrame("tail", 0, false).x).toBe(0);
  });

  it("냥: 말풍선만(통통하면 배부르다는 말)", () => {
    expect(anticFrame("meow", 0, false, 0).say).toBe("냥");
    expect(anticFrame("meow", 0, true, 0).say).toMatch(/배부르다/);
  });

  it("다음 놀이까지 9~20초", () => {
    expect(nextGapMs(0)).toBe(9000);
    expect(nextGapMs(0.999)).toBeLessThan(20_000);
  });

  it("모든 그림의 크기가 적혀 있다", () => {
    expect(ANTIC_SPRITES.every((s) => SPRITE_PX[s][0] > 0 && SPRITE_PX[s][1] > 0)).toBe(true);
  });
});
