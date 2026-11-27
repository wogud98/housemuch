import { describe, expect, it } from "vitest";

import { cellsPath } from "./pixelArt";

describe("픽셀 칸 그림 → path", () => {
  it("고른 글자의 칸만 1×1 사각형으로", () => {
    expect(cellsPath(["#.", ".#"], "#")).toBe("M0 0h1v1h-1zM1 1h1v1h-1z");
    expect(cellsPath(["#.", ".#"], "o")).toBe("");
  });
});
