import { describe, expect, it } from "vitest";

import { facilitiesToGeoJSON, facilitiesUrl } from "./api";
import { enabledKinds, FACILITY_KINDS,
  FACILITY_STYLE, facilityImageId, iconImageExpression } from "./facilities";

describe("생활 시설", () => {
  it("켜진 칩만, 항상 같은 순서로 보낸다", () => {
    expect(enabledKinds({ store: true, school: true })).toEqual([
      "school",
      "store",
    ]);
    expect(enabledKinds({})).toEqual([]);
  });

  it("주소에 kinds를 여러 번 넣는다", () => {
    expect(
      facilitiesUrl(
        [127.1, 36.2, 127.3, 36.4],
        ["school", "store"],
        "http://api",
      ),
    ).toBe(
      "http://api/facilities?bbox=127.1000%2C36.2000%2C127.3000%2C36.4000&kinds=school&kinds=store",
    );
  });

  it("마커 → GeoJSON", () => {
    const fc = facilitiesToGeoJSON([
      {
        id: 1,
        kind: "school",
        category: "초등학교",
        name: "A초",
        lng: 127,
        lat: 36,
      },
    ]);
    expect(fc.features[0].geometry.coordinates).toEqual([127, 36]);
    expect(fc.features[0].properties).toEqual({
      id: 1,
      kind: "school",
      category: "초등학교",
      name: "A초",
    });
  });

  it("지도는 종류마다 아이콘 이미지를 고르고, 이미지 이름은 등록할 때와 같다", () => {
    expect(iconImageExpression()).toEqual(["concat", "hm-facility-", ["get", "kind"]]);
    expect(facilityImageId("hospital")).toBe("hm-facility-hospital");
    expect(new Set(Object.values(FACILITY_STYLE).map((s) => s.color)).size).toBe(FACILITY_KINDS.length); // 시설마다 다른 색
  });

  it("종류마다 서로 다른 아이콘 모양이 있다(색만으로 구분하지 않음)", () => {
    const shapes = Object.values(FACILITY_STYLE).map((s) => s.icon.paths.join("|"));
    expect(shapes.every((p) => p.length > 0)).toBe(true);
    expect(new Set(shapes).size).toBe(FACILITY_KINDS.length); // 시설마다 다른 모양
  });

  it("아이콘 색은 흰 그림과 대비 3:1 이상이다", () => {
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const l = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
    };
    for (const { color } of Object.values(FACILITY_STYLE)) {
      expect(1.05 / (lum(color) + 0.05)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("생활 시설 대분류", () => {
  it("모든 시설이 정확히 한 대분류에 들어 있다", async () => {
    const { FACILITY_GROUPS } = await import("./facilities");
    const all = FACILITY_GROUPS.flatMap((g) => g.kinds);
    expect(new Set(all).size).toBe(all.length); // 겹침 없음
    expect([...all].sort()).toEqual(Object.keys(FACILITY_STYLE).sort()); // 빠짐 없음
  });
});
