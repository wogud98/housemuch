import { describe, expect, it } from "vitest";

import { affordableUrl, complexesUrl, markersToGeoJSON, parseSseEvent, regionUrl, regulatedAreaFor, searchUrl, statsUrl } from "./api";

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

describe("searchUrl", () => {
  it("검색어를 안전하게 인코딩한다", () => {
    expect(searchUrl("도안 우미린&x=1", "http://api")).toBe("http://api/search?q=%EB%8F%84%EC%95%88+%EC%9A%B0%EB%AF%B8%EB%A6%B0%26x%3D1");
  });
});

describe("complexesUrl / markersToGeoJSON", () => {
  it("범위를 반올림해 캐시가 잘 맞게 한다", () => {
    expect(complexesUrl([127.123456, 36.1, 127.2, 36.2], "apartment", "http://api")).toBe(
      "http://api/complexes?bbox=127.1235%2C36.1000%2C127.2000%2C36.2000&type=apartment",
    );
  });

  it("마커를 지도용 GeoJSON 점으로 바꾼다", () => {
    const fc = markersToGeoJSON(
      [{ id: 1, name: "A", lng: 127, lat: 36, n: 3, median_per_m2: 5_000_000, last_deal_date: null }],
      (m) => `${m.n}건`,
    );
    expect(fc.features[0].geometry.coordinates).toEqual([127, 36]);
    expect(fc.features[0].properties).toEqual({ id: 1, name: "A", n: 3, per_m2: 5_000_000, short: "3건", full: "A\n3건" });
  });

  it("평당가가 없으면 알약에 이름만", () => {
    const fc = markersToGeoJSON(
      [{ id: 2, name: "B", lng: 127, lat: 36, n: 0, median_per_m2: null, last_deal_date: null }],
      () => null,
    );
    expect(fc.features[0].properties).toEqual({ id: 2, name: "B", n: 0, per_m2: null, short: "B", full: "B" });
  });
});

describe("regulatedAreaFor (이 동네가 대출 규제지역인지)", () => {
  const areas = [
    { prefix: "11", name: "서울특별시 전역", since: "2025-10-16", designations: [], source: { title: "", url: "" } },
    { prefix: "41290", name: "과천시", since: "2025-10-16", designations: [], source: { title: "", url: "" } },
  ];
  it("코드 앞자리로 찾는다", () => {
    expect(regulatedAreaFor(areas, "1117010100")?.name).toBe("서울특별시 전역");
    expect(regulatedAreaFor(areas, "4129010100")?.name).toBe("과천시");
    expect(regulatedAreaFor(areas, "4111310100")).toBeNull(); // 수원 권선구(비규제)
  });
});

describe("parseSseEvent (상담 진행 단계 스트림)", () => {
  it("event·data를 읽는다", () => {
    expect(parseSseEvent('event: stage\ndata: {"stage": "calc"}')).toEqual({ event: "stage", data: { stage: "calc" } });
  });
  it("data가 없거나 JSON이 아니면 null", () => {
    expect(parseSseEvent("event: stage")).toBeNull();
    expect(parseSseEvent("event: x\ndata: {oops")).toBeNull();
  });
});

describe("affordableUrl (살 수 있는 곳 히트맵)", () => {
  it("구분별 최대 집값과 최소 면적을 쿼리로", () => {
    const url = affordableUrl(
      { level: "sigungu", type: "apartment", maxByClass: { regulated: 250_000_000.7, capital: 4e8, local: 5e8 }, minAreaM2: 59 },
      "http://api",
    );
    expect(url).toBe(
      "http://api/stats/affordable?level=sigungu&type=apartment&max_regulated=250000000&max_capital=400000000&max_local=500000000&min_area_m2=59",
    );
    expect(affordableUrl({ level: "dong", type: "officetel", maxByClass: { regulated: 1, capital: 2, local: 3 }, minAreaM2: null }, "http://api")).not.toContain("min_area");
  });
});
