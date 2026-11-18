import { describe, expect, it } from "vitest";

import { getApiBaseUrl, KOREA_INITIAL_VIEW, KOREA_MAX_BOUNDS } from "./config";

describe("getApiBaseUrl", () => {
  it("환경변수가 없으면 로컬 개발 주소를 쓴다", () => {
    expect(getApiBaseUrl(undefined)).toBe("http://localhost:8000");
    expect(getApiBaseUrl("  ")).toBe("http://localhost:8000");
  });

  it("끝의 슬래시를 지운다", () => {
    expect(getApiBaseUrl("https://api.example.com///")).toBe("https://api.example.com");
  });
});

describe("지도 초기 설정", () => {
  it("초기 중심이 이동 가능 범위 안에 있다", () => {
    const [lng, lat] = KOREA_INITIAL_VIEW.center;
    const [[west, south], [east, north]] = KOREA_MAX_BOUNDS;
    expect(lng).toBeGreaterThan(west);
    expect(lng).toBeLessThan(east);
    expect(lat).toBeGreaterThan(south);
    expect(lat).toBeLessThan(north);
  });
});
