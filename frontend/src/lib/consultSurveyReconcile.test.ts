import { describe, expect, it } from "vitest";

import { EMPTY_ANSWERS, reconcile, type SurveyAnswers } from "./consultSurvey";

// 다시 맞춰도 같은 결과(멱등): 한 규칙이 바꾼 칸이 다른 규칙과 어긋나는 경우(코드 리뷰 2026-11-28)
const again = (prev: SurveyAnswers, next: SurveyAnswers) => {
  const r = reconcile(prev, next);
  return { r, twice: reconcile(prev, r.answers).answers };
};

describe("reconcile 되풀이", () => {
  it("단독세대주를 고르면 출산도 비운다", () => {
    const prev = { ...EMPTY_ANSWERS, newborn: true, kids: 2 };
    const { r, twice } = again(prev, { ...prev, under30: "yes" });
    expect(r.answers.newborn).toBe(false);
    expect(r.answers.kids).toBe(0);
    expect(twice).toEqual(r.answers);
  });
  it("출산을 켜 자녀가 1명이 되면 단독세대주를 끈다", () => {
    const prev = { ...EMPTY_ANSWERS, under30: "yes" as const, head: "yes" as const };
    const { r, twice } = again(prev, { ...prev, newborn: true });
    expect(r.answers.kids).toBe(1);
    expect(r.answers.under30).toBe("no");
    expect(twice).toEqual(r.answers);
  });
});
