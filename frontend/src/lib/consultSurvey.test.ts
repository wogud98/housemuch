import { describe, expect, it } from "vitest";

import type { ConsultProfile } from "./api";
import {
  answersWithValues,
  EMPTY_ANSWERS,
  fromProfile,
  isComplete,
  missingRequired,
  NO_CONSENT,
  summaryOf,
  toBody,
} from "./consultSurvey";

const filled = { ...EMPTY_ANSWERS, home: "no_home" as const, head: "unknown" as const, savings: "15000", income: "7000" };

describe("상담 전 설문 값 규칙", () => {
  it("필수는 보유 주택·세대주(모름도 답)·모은 돈·연소득", () => {
    expect(missingRequired(EMPTY_ANSWERS)).toEqual(["보유 주택", "세대주", "모은 돈", "연소득"]);
    expect(isComplete(filled)).toBe(true);
  });

  it("모름은 null, 금액은 만원 → 원, 저장 동의는 '내 상황 저장' 위에서만", () => {
    const b = toBody({ ...filled, first: "yes", dual: true }, { situation: false, amounts: true, sensitive: true });
    expect(b.situation.household_head).toBeNull();
    expect(b.situation.first_home).toBe(true);
    expect(b.situation.dual_income).toBe(true);
    expect(b.amounts.savings).toBe(150_000_000);
    expect(b.amounts.spouse_income).toBeNull();
    expect([b.save_situation, b.save_amounts, b.save_sensitive]).toEqual([false, false, false]);
  });

  it("저장된 설문을 화면 값으로(저장 안 한 금액은 이 브라우저 값 유지)", () => {
    const body = toBody(filled, NO_CONSENT);
    const profile: ConsultProfile = {
      saved: true,
      situation: { ...body.situation, newlywed: true },
      sensitive: null,
      amounts: null,
      confirmed_at: "2026-11-27T00:00:00Z",
      needs_recheck: false,
      amounts_saving_available: true,
      recheck_days: 90,
      inactive_delete_days: 30,
    };
    const { answers, consent } = fromProfile(profile, { ...EMPTY_ANSWERS, savings: "9000" });
    expect(answers.newlywed).toBe(true);
    expect(answers.head).toBe("unknown");
    expect(answers.savings).toBe("9000");
    expect(consent).toEqual({ situation: true, amounts: false, sensitive: false });
    expect(fromProfile({ ...profile, saved: false }, filled).answers).toBe(filled);
  });

  it("마이페이지 한 줄 요약(민감정보·금액은 넣지 않음)", () => {
    expect(summaryOf(EMPTY_ANSWERS)).toBeNull();
    const a = { ...filled, head: "yes" as const, newlywed: true, kids: 1, disabled: true };
    expect(summaryOf(a)).toBe("집 없음 · 세대주 · 신혼 · 자녀 1명");
  });
});

describe("상담 고치기 값 → 입력창, 금액 글 → 원", () => {
  it("고친 금액(원)·생애최초를 입력창 값(만원 글)에 반영하고 나머지는 그대로", () => {
    const a = { ...EMPTY_ANSWERS, home: "one_home" as const, savings: "10000", newborn: true };
    const next = answersWithValues(a, { savings: 200_000_000, first_home: false });
    expect(next).toMatchObject({ home: "one_home", savings: "20000", first: "no", newborn: true });
    expect(answersWithValues(a, {})).toEqual(a);
  });
  it("쉼표가 든 금액도 원으로(NaN을 서버에 보내지 않음)", () => {
    const body = toBody({ ...EMPTY_ANSWERS, home: "no_home", savings: "1,500", income: "abc" }, NO_CONSENT);
    expect(body.amounts.savings).toBe(15_000_000);
    expect(body.amounts.annual_income).toBeNull();
  });
});
