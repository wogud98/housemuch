import { describe, expect, it } from "vitest";

import { roadviewUrl } from "./roadview";

describe("로드뷰 링크", () => {
  it("위도·경도로 카카오맵 로드뷰 주소", () => {
    expect(roadviewUrl(37.4567891234, 127.0123)).toBe("https://map.kakao.com/link/roadview/37.456789,127.012300");
  });
  it("좌표가 없으면 없음", () => {
    expect(roadviewUrl(null, 127)).toBeNull();
    expect(roadviewUrl(37, undefined)).toBeNull();
  });
});
