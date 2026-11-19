import { describe, expect, it } from "vitest";

import { regionUrl, statsUrl } from "./api";

describe("statsUrl", () => {
  it("단계·유형을 쿼리로 붙인다", () => {
    expect(statsUrl({ level: "dong", type: "apartment" }, "http://api")).toBe(
      "http://api/stats?level=dong&type=apartment",
    );
  });

  it("기준 월이 있으면 함께 붙인다", () => {
    expect(statsUrl({ level: "sido", type: "detached", baseYm: "202610" }, "http://api")).toBe(
      "http://api/stats?level=sido&type=detached&base_ym=202610",
    );
  });
});

describe("regionUrl", () => {
  it("지역 코드와 유형을 붙인다", () => {
    expect(regionUrl("3020011100", "row_house", "http://api")).toBe("http://api/regions/3020011100?type=row_house");
  });
});
