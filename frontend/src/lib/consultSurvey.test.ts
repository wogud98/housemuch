import { describe, expect, it } from "vitest";

import type { ConsultProfile } from "./api";
import {
  answersWithValues,
  EMPTY_ANSWERS,
  fromProfile,
  isComplete,
  missingRequired,
  NO_CONSENT,
  reconcile,
  summaryOf,
  toBody,
} from "./consultSurvey";

const filled = { ...EMPTY_ANSWERS, home: "no_home" as const, head: "unknown" as const, savings: "15000", income: "7000" };

describe("상담 전 설문 값 규칙", () => {
  it("필수는 보유 주택·세대주(모름도 답)·모은 돈·연소득", () => {
    expect(missingRequired(EMPTY_ANSWERS)).toEqual(["보유 주택", "세대주", "모은 돈", "연소득"]);
    expect(isComplete(filled)).toBe(true);
  });

  it("모름은 null, 금액은 만원 → 원, 저장 동의는 '내 정보 저장' 위에서만, 민감정보는 보내지 않음", () => {
    const b = toBody({ ...filled, first: "yes", dual: true, disabled: true }, { situation: false, amounts: true });
    expect(b.situation.household_head).toBeNull();
    expect(b.situation.first_home).toBe(true);
    expect(b.situation.dual_income).toBe(true);
    expect(b.amounts.savings).toBe(150_000_000);
    expect(b.amounts.spouse_income).toBeNull();
    expect([b.save_situation, b.save_amounts]).toEqual([false, false]);
    expect("sensitive" in b).toBe(false);
  });

  it("저장된 설문을 화면 값으로(저장 안 한 금액은 이 브라우저 값 유지)", () => {
    const body = toBody(filled, NO_CONSENT);
    const profile: ConsultProfile = {
      saved: true,
      situation: { ...body.situation, newlywed: true },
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
    expect(consent).toEqual({ situation: true, amounts: false });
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

describe("서로 맞지 않는 답 맞추기(방금 고친 칸이 이김)", () => {
  const base = { ...EMPTY_ANSWERS, home: "no_home" as const, head: "yes" as const };
  it("집이 있으면 생애최초 아님, 생애최초면 집 없음", () => {
    const r = reconcile({ ...base, first: "yes" }, { ...base, first: "yes", home: "one_home" });
    expect(r.answers.first).toBe("no");
    expect(r.notes).toHaveLength(1);
    const r2 = reconcile({ ...base, home: "multi" }, { ...base, home: "multi", first: "yes" });
    expect(r2.answers.home).toBe("no_home");
  });
  it("단독세대주(혼자인 세대주)면 세대주 예, 가족 항목은 비움 — 집 보유와는 상관없음", () => {
    const prev = { ...base, head: "no" as const, newlywed: true, kids: 2 };
    const r = reconcile(prev, { ...prev, under30: "yes" });
    expect(r.answers).toMatchObject({ head: "yes", newlywed: false, kids: 0, home: "no_home" });
  });
  it("가족을 고르면 단독세대주 아니오, 세대주가 아니면 단독세대주 아니오", () => {
    const solo = { ...base, under30: "yes" as const };
    expect(reconcile(solo, { ...solo, dual: true }).answers.under30).toBe("no");
    expect(reconcile(solo, { ...solo, kids: 1 }).answers.under30).toBe("no");
    expect(reconcile(solo, { ...solo, head: "no" }).answers.under30).toBe("no");
  });
  it("한부모와 신혼·맞벌이는 함께일 수 없고, 출산·한부모는 자녀가 있다", () => {
    const married = { ...base, newlywed: true, dual: true };
    const r = reconcile(married, { ...married, singleParent: true });
    expect(r.answers).toMatchObject({ singleParent: true, newlywed: false, dual: false, kids: 1 });
    const sp = { ...base, singleParent: true, kids: 1 };
    expect(reconcile(sp, { ...sp, dual: true }).answers.singleParent).toBe(false);
    expect(reconcile(base, { ...base, newborn: true }).answers.kids).toBe(1);
    const nb = { ...base, newborn: true, kids: 1 };
    expect(reconcile(nb, { ...nb, kids: 0 }).answers.newborn).toBe(false);
  });
  it("맞지 않는 것이 없으면 그대로", () => {
    const r = reconcile(base, { ...base, fraud: true });
    expect(r.answers).toEqual({ ...base, fraud: true });
    expect(r.notes).toEqual([]);
  });
});
