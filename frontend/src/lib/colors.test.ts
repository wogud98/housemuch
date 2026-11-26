import { describe, expect, it } from "vitest";

import {
  buildFillColorExpression,
  classOf,
  colorFor,
  formatKrw,
  NO_DATA_COLOR,
  perPyeong,
  PRICE_RAMP,
  valuedCodes,
} from "./colors";

const BREAKS = [10, 20, 30, 40, 50, 60];

describe("classOf (backend color_scale.class_of와 같은 규칙)", () => {
  it("경계보다 작으면 아래 단계, 같거나 크면 위 단계", () => {
    expect(classOf(5, BREAKS)).toBe(0);
    expect(classOf(10, BREAKS)).toBe(1);
    expect(classOf(59, BREAKS)).toBe(5);
    expect(classOf(60, BREAKS)).toBe(6);
  });
});

describe("colorFor", () => {
  it("가장 낮은 값은 가장 옅은 색, 가장 높은 값은 가장 진한 색", () => {
    expect(colorFor(1, BREAKS)).toBe(PRICE_RAMP[0]);
    expect(colorFor(999, BREAKS)).toBe(PRICE_RAMP[6]);
  });

  it("값이 없으면 데이터 부족 색", () => {
    expect(colorFor(null, BREAKS)).toBe(NO_DATA_COLOR);
  });

  it("경계가 없으면 가운데 색 하나", () => {
    expect(colorFor(123, [])).toBe(PRICE_RAMP[3]);
  });

  it("경계가 합쳐져 적어도 양 끝 색을 쓴다", () => {
    expect(colorFor(1, [10, 20])).toBe(PRICE_RAMP[0]);
    expect(colorFor(25, [10, 20])).toBe(PRICE_RAMP[6]);
  });
});

describe("buildFillColorExpression", () => {
  it("코드별 색 match 표현식을 만들고, 목록에 없는 지역은 데이터 부족 색", () => {
    const expr = buildFillColorExpression(
      [
        { code: "1100000000", value: 999 },
        { code: "3000000000", value: null },
      ],
      BREAKS,
    );
    expect(expr).toEqual([
      "match",
      ["get", "code"],
      "1100000000",
      PRICE_RAMP[6],
      "3000000000",
      NO_DATA_COLOR,
      NO_DATA_COLOR,
    ]);
  });

  it("빈 목록이면 전부 데이터 부족 색 (match는 짝이 하나 이상 있어야 해서 따로 처리)", () => {
    expect(buildFillColorExpression([], BREAKS)).toEqual(["literal", NO_DATA_COLOR]);
  });
});

describe("valuedCodes", () => {
  it("대표값이 있는 지역만 고른다(나머지는 빗금으로 칠한다)", () => {
    expect(
      valuedCodes([
        { code: "a", value: 1 },
        { code: "b", value: null },
      ]),
    ).toEqual(["a"]);
  });
});

describe("금액 표시", () => {
  it("억·만 단위로 짧게", () => {
    expect(formatKrw(3_456_000_000)).toBe("35억");
    expect(formatKrw(345_600_000)).toBe("3.5억");
    expect(formatKrw(85_000_000)).toBe("8,500만");
  });

  it("㎡당 가격을 평당으로", () => {
    expect(Math.round(perPyeong(10_000_000))).toBe(33_058_000);
  });
});


describe("금액 0", () => {
  it("0만이 아니라 0", async () => {
    const { formatKrw, formatKrwExact } = await import("./colors");
    expect(formatKrw(0)).toBe("0");
    expect(formatKrwExact(0)).toBe("0");
  });
});
