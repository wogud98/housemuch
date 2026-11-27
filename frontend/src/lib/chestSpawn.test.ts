import { describe, expect, it } from "vitest";

import { ACTIVE_WINDOW_MS, BROWSE_EVERY_MS, canOpen, FRESH, MIN_ZOOM, tick } from "./chestSpawn";

const view = (over: Partial<{ zoom: number; lastMoveAt: number | null; visible: boolean }> = {}) => ({
  zoom: MIN_ZOOM,
  lastMoveAt: 0,
  visible: true,
  ...over,
});

describe("보물상자 나타나기", () => {
  it("단지 단계에서 움직이며 둘러본 시간이 2분 쌓일 때마다 한 번 굴린다", () => {
    let b = FRESH;
    let rolls = 0;
    for (let t = 0; t <= 5 * 60_000; t += 5_000) {
      const r = tick(b, t, view({ lastMoveAt: t - 1_000 }));
      b = r.browse;
      rolls += r.roll ? 1 : 0;
    }
    expect(rolls).toBe(2); // 5분 → 2분·4분
  });

  it("확대가 작거나, 30초 넘게 안 움직였거나, 화면이 가려졌으면 세지 않는다", () => {
    const start = tick(FRESH, 0, view()).browse;
    expect(tick(start, 5_000, view({ zoom: MIN_ZOOM - 1, lastMoveAt: 4_000 })).browse.activeMs).toBe(0);
    expect(tick(start, 40_000, view({ lastMoveAt: 0 })).browse.activeMs).toBe(0); // 마지막 움직임이 30초 넘음
    expect(tick(start, 5_000, view({ lastMoveAt: 4_000, visible: false })).browse.activeMs).toBe(0);
    // 오래 비웠다 돌아와도 한 번에 최대 30초만 더한다(탭을 둔 채 시간을 벌지 못하게)
    expect(tick(start, BROWSE_EVERY_MS * 3, view({ lastMoveAt: BROWSE_EVERY_MS * 3 })).browse.activeMs).toBe(ACTIVE_WINDOW_MS);
  });

  it("열 수 있을 때만", () => {
    const w = { odds: { stray: 0.4, miss: 0.2 }, opens_left: 1, next_open_at: null };
    expect(canOpen(w, 0)).toBe(true);
    expect(canOpen({ ...w, opens_left: 0 }, 0)).toBe(false);
    expect(canOpen({ ...w, odds: {} }, 0)).toBe(false); // 다 모음
    expect(canOpen({ ...w, next_open_at: "2026-11-28T01:10:00Z" }, Date.parse("2026-11-28T01:05:00Z"))).toBe(false);
    expect(canOpen({ ...w, next_open_at: "2026-11-28T01:10:00Z" }, Date.parse("2026-11-28T01:10:00Z"))).toBe(true);
    expect(canOpen(null, 0)).toBe(false);
  });
});
