import { describe, expect, it } from "vitest";

import { LEVEL_ZOOM } from "./levels";
import { COMPLEX_MIN_ZOOM, stageAt, stageEntryZoom, ZOOM_SCALE, ZOOM_STAGES, zoomFraction } from "./zoomScale";

describe("확대 단계 눈금", () => {
  it("단계 경계는 지도가 쓰는 값과 같고 빈틈없이 이어진다", () => {
    expect(ZOOM_STAGES.map((s) => s.key)).toEqual(["sido", "sigungu", "dong", "complex"]);
    expect(ZOOM_STAGES[1].from).toBe(LEVEL_ZOOM.sigungu.min);
    expect(ZOOM_STAGES[2].from).toBe(LEVEL_ZOOM.dong.min);
    expect(ZOOM_STAGES[3].from).toBe(COMPLEX_MIN_ZOOM);
    for (let i = 1; i < ZOOM_STAGES.length; i++) expect(ZOOM_STAGES[i].from).toBe(ZOOM_STAGES[i - 1].to);
    expect(ZOOM_STAGES[0].from).toBe(ZOOM_SCALE.min);
    expect(ZOOM_STAGES.at(-1)?.to).toBe(ZOOM_SCALE.max);
  });

  it("지금 확대가 어느 단계인지", () => {
    expect(stageAt(4).key).toBe("sido");
    expect(stageAt(LEVEL_ZOOM.sigungu.min).key).toBe("sigungu");
    expect(stageAt(12).key).toBe("dong");
    expect(stageAt(COMPLEX_MIN_ZOOM).key).toBe("complex");
    expect(stageAt(22).key).toBe("complex");
  });

  it("눈금 위 높이는 0~1 안", () => {
    expect(zoomFraction(ZOOM_SCALE.min)).toBe(0);
    expect(zoomFraction(ZOOM_SCALE.max)).toBe(1);
    expect(zoomFraction(1)).toBe(0);
    expect(zoomFraction(30)).toBe(1);
  });

  it("단계 이름을 누르면 그 단계에서 가장 축소된 확대로(그 단계로 읽힘)", () => {
    for (const s of ZOOM_STAGES) {
      const z = stageEntryZoom(s);
      expect(stageAt(z).key).toBe(s.key);
      expect(z - s.from).toBeLessThan(0.05);
    }
    expect(stageEntryZoom(ZOOM_STAGES[3])).toBeGreaterThanOrEqual(COMPLEX_MIN_ZOOM); // 단지 마커·3D가 보이기 시작
  });
});
