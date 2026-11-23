import { describe, expect, it } from "vitest";

import { COMPLEX_NAME_ZOOM, pillTextExpression } from "./complexMarkers";

describe("단지 알약 글자", () => {
  it("확대 전에는 짧게, 많이 확대하면 이름까지", () => {
    expect(pillTextExpression()).toEqual(["step", ["zoom"], ["get", "short"], COMPLEX_NAME_ZOOM, ["get", "full"]]);
  });
});
