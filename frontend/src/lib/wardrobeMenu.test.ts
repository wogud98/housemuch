import { describe, expect, it } from "vitest";

import { byTier, TIER_ORDER } from "@/lib/hatOrder";
import { HAT_FACE, HAT_NAMES } from "@/lib/jaeriLook";
import { oddsParts } from "@/lib/wardrobeOdds";

// 사용자 요청 2026-11-28: 모자는 등급 순, 재리 옆 모자 고르기는 얼굴만, 확률 한 줄에 등급 색 칸
describe("byTier", () => {
  it("귀한 등급부터, 첫 로그인 선물은 맨 뒤, 같은 등급은 받은 순서 그대로", () => {
    const hats = [
      { key: "melon", tier: "special" as const },
      { key: "cap", tier: "stray" as const },
      { key: "sunvisor", tier: "stray" as const },
      { key: "rabbit", tier: "house" as const },
      { key: "witch", tier: "divine" as const },
      { key: "devil", tier: "divine" as const },
    ];
    expect(byTier(hats).map((h) => h.key)).toEqual(["witch", "devil", "rabbit", "cap", "sunvisor", "melon"]);
    expect(hats[0].key).toBe("melon"); // 받은 배열은 그대로 둔다
  });

  it("등급 순서표에 네 등급이 다 있다", () => {
    expect([...TIER_ORDER].sort()).toEqual(["divine", "house", "special", "stray"]);
  });
});

describe("HAT_FACE", () => {
  it("모든 모자(모자 없음 포함)에 그림 안쪽 얼굴 자리가 있다", () => {
    for (const key of Object.keys(HAT_NAMES) as (keyof typeof HAT_NAMES)[]) {
      const [x, y, w, h] = HAT_FACE[key];
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(1); // 가로는 그림 폭 안
      expect(w).toBeGreaterThan(0);
      expect(h).toBeGreaterThan(0);
      expect(y + h).toBeLessThan(0.8); // 얼굴만: 몸통(그림 아래쪽)까지 내려가지 않는다
    }
  });
});

describe("oddsParts", () => {
  it("등급 순서대로 조각을 내고 없는 등급은 뺀다", () => {
    expect(oddsParts({ miss: 0.2, divine: 0.1, stray: 0.4, house: 0.3 })).toEqual([
      { key: "stray", label: "길냥이", pct: 40 },
      { key: "house", label: "집냥이", pct: 30 },
      { key: "divine", label: "묘신", pct: 10 },
      { key: "miss", label: "꽝", pct: 20 },
    ]);
    expect(oddsParts({ house: 0.375, divine: 0.125 }).map((p) => p.pct)).toEqual([37.5, 12.5]);
    expect(oddsParts({})).toEqual([]);
  });
});
