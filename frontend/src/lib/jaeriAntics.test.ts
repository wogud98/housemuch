import { describe, expect, it } from "vitest";

import {
  ANTIC_SPRITES,
  anticDuration,
  anticFrame,
  CHUBBY_AT,
  exercise,
  feed,
  LINES,
  nextGapMs,
  parseWeight,
  pickAntic,
  pickLine,
  pickWalkTarget,
  restSprite,
  SLIM,
  SPRITE_PX,
} from "./jaeriAntics";

describe("재리 몸무게", () => {
  it(`츄르 ${CHUBBY_AT}번이면 통통, 통통하면 더 못 먹는다`, () => {
    let w = SLIM;
    for (let i = 0; i < CHUBBY_AT - 1; i++) w = feed(w).weight;
    expect(w.chubby).toBe(false);
    const last = feed(w);
    expect(last.becameChubby).toBe(true);
    expect(feed(last.weight).ok).toBe(false);
  });

  it("놀아 주면 살이 빠지고, 다 빠지면 날씬", () => {
    let w = { churu: CHUBBY_AT, chubby: true };
    for (let i = 0; i < CHUBBY_AT - 1; i++) {
      const r = exercise(w);
      expect(r.slimmed).toBe(false);
      w = r.weight;
    }
    const done = exercise(w);
    expect(done.slimmed).toBe(true);
    expect(done.weight).toEqual(SLIM);
    expect(feed(done.weight).ok).toBe(true); // 다시 먹을 수 있다
  });

  it("저장된 몸무게는 확인해서 읽는다", () => {
    expect(parseWeight({ churu: 99, chubby: true })).toEqual({ churu: CHUBBY_AT, chubby: true });
    expect(parseWeight({ churu: 0, chubby: true })).toEqual(SLIM);
    expect(parseWeight("이상한 값")).toEqual(SLIM);
  });
});

describe("재리 혼자 놀기", () => {
  it("꼬리·걷기를 자주, 통통하면 걷지 않는다", () => {
    for (let r = 0; r < 1; r += 0.05) expect(pickAntic(r, true)).not.toBe("walk");
    const counts = { tail: 0, walk: 0, groom: 0, meow: 0 };
    for (let r = 0; r < 1; r += 0.01) counts[pickAntic(r, false)] += 1;
    expect(counts.tail + counts.walk).toBeGreaterThan(70);
  });

  it("다음 놀이까지 4~9초", () => {
    expect(nextGapMs(0)).toBe(4000);
    expect(nextGapMs(0.999)).toBeLessThan(9000);
  });

  it("걷기 목표는 화면 안(위쪽 막대 아래), 너무 가까우면 반대편", () => {
    const home = { left: 400, top: 600, width: 100, height: 110 };
    const view = { width: 1280, height: 760 };
    for (const [a, b] of [[0, 0], [1, 1], [0.5, 0.2]]) {
      const p = pickWalkTarget(a, b, home, view);
      const left = home.left + p.dx;
      const top = home.top + p.dy;
      expect(left).toBeGreaterThanOrEqual(16);
      expect(left + home.width).toBeLessThanOrEqual(view.width - 16 + 1);
      expect(top).toBeGreaterThanOrEqual(96);
      expect(top + home.height).toBeLessThanOrEqual(view.height - 16 + 1);
    }
    const near = pickWalkTarget((400 - 16) / (1280 - 100 - 32), (600 - 96) / (760 - 110 - 16 - 96), home, view);
    expect(Math.hypot(near.dx, near.dy)).toBeGreaterThan(120);
  });

  it("사선으로 갔다가 제자리로: 가는 길은 목표 쪽을 보고, 끝나면 제자리", () => {
    const plan = { dx: -330, dy: -440 }; // 왼쪽 위로
    const total = anticDuration("walk", plan);
    const mid = anticFrame("walk", 1000, false, 0, plan);
    expect(mid.flip).toBe(true);
    expect(mid.x).toBeLessThan(0);
    expect(mid.y).toBeLessThan(0);
    expect(mid.y / mid.x).toBeCloseTo(plan.dy / plan.dx, 5); // 곧은 사선
    const back = anticFrame("walk", total - 600, false, 0, plan);
    expect(back.flip).toBe(false); // 돌아올 땐 오른쪽(제자리 쪽)을 봄
    expect(anticFrame("walk", total - 1, false, 0, plan)).toEqual({ sprite: null, x: 0, y: 0, flip: false, say: null });
  });

  it("꼬리·그루밍은 제자리에서 그림만, 통통하면 통통 그림", () => {
    const frames = new Set([0, 320, 640, 960].map((t) => anticFrame("tail", t, false).sprite));
    expect(frames).toEqual(new Set(["tail_1", "tail_2", "tail_3"]));
    expect(anticFrame("groom", 0, true).sprite).toBe("chubby_1");
  });

  it("말은 상황마다 여러 문장 중 하나", () => {
    for (const lines of Object.values(LINES)) expect(lines.length).toBeGreaterThan(0);
    expect(LINES.idle.length).toBeGreaterThan(3);
    expect(pickLine(LINES.churu, 0)).toBe(LINES.churu[0]);
    expect(pickLine(LINES.churu, 0.9999)).toBe(LINES.churu[LINES.churu.length - 1]);
    expect(LINES.idleChubby).toContain(anticFrame("meow", 0, true, 0).say);
  });

  it("모든 그림의 크기가 적혀 있다", () => {
    expect(ANTIC_SPRITES.every((s) => SPRITE_PX[s][0] > 0 && SPRITE_PX[s][1] > 0)).toBe(true);
  });

  it("깨어 앉아 있을 때도 새 그림 묶음(놀이 전후에 크기가 튀지 않게)", () => {
    expect(restSprite(null, false)).toBe("tail_1");
    expect(restSprite(null, true)).toBe("chubby_tail_2"); // 통통해도 평소엔 눈 뜬 그림
    expect(restSprite("walk_2", false)).toBe("walk_2");
  });
});
