import { describe, expect, it } from "vitest";

import { facilitiesToGeoJSON, facilitiesUrl } from "./api";
import { enabledKinds, FACILITY_STYLE, kindExpression } from "./facilities";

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

  it("지도 식은 종류마다 색과 글자를 고른다", () => {
    expect(kindExpression("glyph")).toEqual([
      "match",
      ["get", "kind"],
      "school",
      "학",
      "hospital",
      "병",
      "store",
      "마",
      "?",
    ]);
    expect(
      new Set(Object.values(FACILITY_STYLE).map((s) => s.color)).size,
    ).toBe(3);
  });
});
