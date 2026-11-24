import { describe, expect, it } from "vitest";

import { parseSavedView } from "./viewSession";

describe("보던 화면 복원", () => {
  it("저장한 화면을 되살린다", () => {
    const v = { center: [127.03, 37.5], zoom: 13.2, bearing: 20, pitch: 45, code: "1168010100", name: "역삼동", mode: "budget", housingType: "officetel" };
    expect(parseSavedView(JSON.stringify(v))).toEqual(v);
  });
  it("범위 밖·형식 오류는 처음 화면(null), 이상한 값은 기본값으로", () => {
    expect(parseSavedView(null)).toBeNull();
    expect(parseSavedView("{oops")).toBeNull();
    expect(parseSavedView(JSON.stringify({ center: [0, 0], zoom: 5 }))).toBeNull(); // 대한민국 밖
    const v = parseSavedView(JSON.stringify({ center: [127, 36], zoom: 7, code: "<x>", mode: "hack", housingType: "castle" }));
    expect(v).toMatchObject({ code: null, name: null, mode: "price", housingType: "apartment", bearing: 0, pitch: 0 });
  });
});
