import { describe, expect, it } from "vitest";

import { placeLabel } from "@/lib/miniMap";

// 미니맵 위 띠 이름: 경계 타일의 전체 이름 → "구 동"(backend dong_label과 같은 규칙, 이름이 한 곳에서만 나오게)
describe("placeLabel", () => {
  it("시·도를 빼고 바로 위 단계와 동만 남긴다", () => {
    expect(placeLabel("서울특별시 강남구 논현동")).toBe("강남구 논현동");
  });

  it("시 아래 구가 있으면 구와 동", () => {
    expect(placeLabel("경기도 수원시 장안구 파장동")).toBe("장안구 파장동");
  });

  it("시·군·구가 없는 세종은 그대로", () => {
    expect(placeLabel("세종특별자치시 조치원읍")).toBe("세종특별자치시 조치원읍");
  });

  it("낱말이 하나뿐이거나 빈칸이 겹쳐도 깨지지 않는다", () => {
    expect(placeLabel("논현동")).toBe("논현동");
    expect(placeLabel(" 서울특별시  강남구   논현동 ")).toBe("강남구 논현동");
    expect(placeLabel("")).toBe("");
  });
});
