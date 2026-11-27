import { describe, expect, it } from "vitest";

import { EMPTY_ANSWERS } from "./consultSurvey";
import { changedKeys, parseManwon, parseQuestion } from "./questionValues";

describe("질문에서 입력창 값 읽기", () => {
  it("금액 표현 → 만원", () => {
    expect(parseManwon("1억 5천")).toBe(15_000);
    expect(parseManwon("1억5천만원")).toBe(15_000);
    expect(parseManwon("15,000만원")).toBe(15_000);
    expect(parseManwon("1.5억")).toBe(15_000);
    expect(parseManwon("7천")).toBe(7_000);
    expect(parseManwon("5억")).toBe(50_000);
    expect(parseManwon("300만원")).toBe(300);
    expect(parseManwon("서울")).toBeNull();
  });

  it("무엇의 금액인지는 앞에 오는 말로", () => {
    const p = parseQuestion("서울 용산구, 생애최초, 모은 돈 1억 5천, 연봉 7천이면 얼마짜리 집까지?");
    expect(p).toMatchObject({ savings: "15000", income: "7000", first: "yes" });
    expect(parseQuestion("다른 대출 월 상환 50만원, 자산은 3억").other).toBe("50");
    expect(parseQuestion("1억 2천 모았는데 신혼이고 자녀 2명").savings).toBe("12000");
    expect(parseQuestion("1억 2천 모았는데 신혼이고 자녀 2명")).toMatchObject({ newlywed: true, kids: 2 });
    expect(parseQuestion("계약갱신요구권은 몇 번 쓸 수 있나요?")).toEqual({});
  });

  it("입력창과 다른 값만 골라 확인받는다", () => {
    const current = { ...EMPTY_ANSWERS, savings: "15000", income: "6000" };
    expect(changedKeys(parseQuestion("모은 돈 1억 5천, 연봉 7천"), current)).toEqual(["income"]);
  });
});
