import { describe, expect, it } from "vitest";

import {
  COMPLEX_NAME_ZOOM,
  PILL_LIFT,
  pickPriciest,
  pillPerspectiveScale,
  pillText,
  pillTextExpression,
} from "./complexMarkers";

describe("단지 알약 글자", () => {
  it("확대 전에는 짧게, 많이 확대하면 이름까지", () => {
    expect(pillTextExpression()).toEqual(["step", ["zoom"], ["get", "short"], COMPLEX_NAME_ZOOM, ["get", "full"]]);
  });

  it("HTML 알약도 지도 레이어와 같은 확대에서 두 줄로 바뀐다", () => {
    const p = { short: "1.4억", full: "래미안\n1.4억" };
    expect(pillText(p, COMPLEX_NAME_ZOOM - 0.01)).toBe("1.4억");
    expect(pillText(p, COMPLEX_NAME_ZOOM)).toBe("래미안\n1.4억");
  });

  it("알약 아래 끝은 점보다 5.8px 위(글자 띄움 10.8px − 아래 여백 5px)", () => {
    expect(PILL_LIFT).toBeCloseTo(5.8);
  });
});

describe("화면에서 가장 비싼 단지(황금 알약)", () => {
  const c = (id: number, perM2: number | null, n = 1) => ({ id, perM2, n });

  it("㎡당 중위가가 가장 큰 단지 하나", () => {
    expect(pickPriciest([c(1, 30_000_000), c(2, 42_000_000), c(3, 41_999_999)])?.id).toBe(2);
  });

  it("값이 없는 단지(알약에 이름만)는 후보가 아니다", () => {
    expect(pickPriciest([c(1, null), c(2, 10_000_000)])?.id).toBe(2);
    expect(pickPriciest([c(1, null)])).toBeNull();
    expect(pickPriciest([])).toBeNull();
  });

  it("값이 같으면 거래가 많은 단지, 그래도 같으면 id가 작은 단지(순서와 상관없이 같은 하나)", () => {
    expect(pickPriciest([c(1, 5e7, 3), c(2, 5e7, 9)])?.id).toBe(2);
    expect(pickPriciest([c(7, 5e7, 4), c(3, 5e7, 4)])?.id).toBe(3);
    expect(pickPriciest([c(3, 5e7, 4), c(7, 5e7, 4)])?.id).toBe(3);
  });

  it("같은 단지가 두 번 들어와도(타일 경계) 그 단지", () => {
    expect(pickPriciest([c(5, 6e7), c(4, 1e7), c(5, 6e7)])?.id).toBe(5);
  });

  it("후보 객체를 그대로 돌려준다(위치·글자를 함께 쓰게)", () => {
    const a = { ...c(1, 9e7), short: "1억" };
    expect(pickPriciest([a])).toBe(a);
  });
});

describe("3D 화면에서 알약 배율(지도 알약과 같게)", () => {
  const view = { fovDeg: 36.87, height: 800, centerY: 400 };

  it("내려다보면(기울기 0) 어디서나 1배", () => {
    expect(pillPerspectiveScale({ ...view, pitchDeg: 0, y: 30 })).toBeCloseTo(1);
    expect(pillPerspectiveScale({ ...view, pitchDeg: 0, y: 780 })).toBeCloseTo(1);
  });

  it("기울이면 화면 가운데 높이는 1배, 위(먼 곳)는 작게, 아래(가까운 곳)는 크게", () => {
    expect(pillPerspectiveScale({ ...view, pitchDeg: 60, y: 400 })).toBeCloseTo(1);
    // 시야각 36.87°면 초점 거리 = 400 / tan(18.435°) ≈ 1200px. 위로 300px: 깊이 비 1 − tan60° × 0.25 ≈ 0.567 → 0.783배
    expect(pillPerspectiveScale({ ...view, pitchDeg: 60, y: 100 })).toBeCloseTo(0.7835, 3);
    expect(pillPerspectiveScale({ ...view, pitchDeg: 60, y: 700 })).toBeCloseTo(1.2165, 3);
  });

  it("지평선 너머처럼 깊이 비가 음수가 되는 자리는 0~4 범위로 자른다", () => {
    expect(pillPerspectiveScale({ ...view, pitchDeg: 85, y: -2000 })).toBe(0);
    expect(pillPerspectiveScale({ ...view, pitchDeg: 85, y: 50_000 })).toBe(4);
  });
});
