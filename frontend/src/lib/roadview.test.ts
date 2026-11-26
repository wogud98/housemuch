import { describe, expect, it } from "vitest";

import { popupFeatures, roadviewUrl } from "./roadview";

describe("로드뷰 링크", () => {
  it("위도·경도로 카카오맵 로드뷰 주소", () => {
    expect(roadviewUrl(37.4567891234, 127.0123)).toBe("https://map.kakao.com/link/roadview/37.456789,127.012300");
  });
  it("좌표가 없으면 없음", () => {
    expect(roadviewUrl(null, 127)).toBeNull();
    expect(roadviewUrl(37, undefined)).toBeNull();
  });
});

describe("로드뷰 창 위치", () => {
  it("지금 창 가운데에 960×640", () => {
    expect(popupFeatures({ screenX: 100, screenY: 50, outerWidth: 1440, outerHeight: 900 })).toBe(
      "popup,width=960,height=640,left=340,top=180",
    );
  });
  it("창이 작으면 그 안에 들어가게 줄인다", () => {
    expect(popupFeatures({ screenX: 0, screenY: 0, outerWidth: 700, outerHeight: 600 })).toBe(
      "popup,width=660,height=520,left=20,top=40",
    );
  });
});
