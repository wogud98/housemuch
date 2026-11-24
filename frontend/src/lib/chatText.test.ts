import { describe, expect, it } from "vitest";

import { parseAnswer } from "./chatText";

describe("상담 답변 글 나누기", () => {
  it("굵게·출처 번호만 알아보고 나머지는 글 그대로", () => {
    expect(parseAnswer("최대 **2억 5,000만 원**입니다[1]. <b>x</b>")).toEqual([
      { kind: "text", text: "최대 " },
      { kind: "bold", text: "2억 5,000만 원" },
      { kind: "text", text: "입니다" },
      { kind: "cite", ns: [1] },
      { kind: "text", text: ". <b>x</b>" }, // HTML은 글자로 남는다(넣지 않음)
    ]);
  });

  it("묶은 출처 번호 [1, 2]", () => {
    expect(parseAnswer("2년입니다 [1, 2].")).toEqual([
      { kind: "text", text: "2년입니다 " },
      { kind: "cite", ns: [1, 2] },
      { kind: "text", text: "." },
    ]);
  });

  it("짝이 안 맞는 별표는 그대로", () => {
    expect(parseAnswer("5 * 3 = **15")).toEqual([{ kind: "text", text: "5 * 3 = **15" }]);
  });
});
