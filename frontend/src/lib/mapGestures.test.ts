import { describe, expect, it } from "vitest";

import { boundsOf, HISTORY_LIMIT, rightClickAction, ViewHistory } from "./mapGestures";

describe("마우스 동작", () => {
  it("오른쪽 클릭 횟수 → 동작", () => {
    expect(rightClickAction(1)).toBe("deselect");
    expect(rightClickAction(2)).toBe("back");
    expect(rightClickAction(3)).toBe("reset");
    expect(rightClickAction(5)).toBe("reset");
  });

  it("이전 화면 기록은 최근 것부터, 최대 개수까지만", () => {
    const h = new ViewHistory();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) h.push({ center: [i, 0], zoom: i, bearing: 0 });
    expect(h.size).toBe(HISTORY_LIMIT);
    expect(h.pop()?.zoom).toBe(HISTORY_LIMIT + 4);
    h.clear();
    expect(h.pop()).toBeUndefined();
  });

  it("경계 상자: 여러 선(섬)까지", () => {
    const multi = {
      coordinates: [
        [
          [127, 37],
          [127.2, 37.1],
        ],
        [
          [126.5, 36.9],
          [126.6, 37.3],
        ],
      ],
    };
    expect(boundsOf(multi)).toEqual([126.5, 36.9, 127.2, 37.3]);
    expect(boundsOf({ coordinates: [] })).toBeNull();
    expect(boundsOf(null)).toBeNull();
  });
});


describe("되돌아가기 기록에 선택 담기", () => {
  it("카메라와 그때 선택을 함께 꺼낸다", () => {
    const h = new ViewHistory();
    const cam = { center: [127, 37] as [number, number], zoom: 12, bearing: 0 };
    h.push(cam, { code: "1165010600", complexId: null });
    h.push({ ...cam, zoom: 16 });
    expect(h.popEntry()?.sel).toBeUndefined();
    expect(h.popEntry()).toEqual({ camera: cam, sel: { code: "1165010600", complexId: null } });
    expect(h.size).toBe(0);
  });
});
