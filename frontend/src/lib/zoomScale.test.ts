import { describe, expect, it } from "vitest";

import { LEVEL_ZOOM } from "./levels";
import { COMPLEX_MIN_ZOOM, stageAt, stageCenterZoom, ZOOM_SCALE, ZOOM_STAGES, zoomFraction } from "./zoomScale";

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
    expect(stageCenterZoom(ZOOM_STAGES[3])).toBeGreaterThan(COMPLEX_MIN_ZOOM);
  });
});
