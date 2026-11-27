/**
 * 상담 전 설문 "내 상황"의 화면 값 ↔ 서버 값 규칙(한 곳, 순수 함수). specs/003 6-1.
 * 화면은 "예/아니오/모름", 금액은 만원 문자열로 들고, 서버(/me/consult-profile)·계산(/loan/options)에는 이 규칙으로 바꿔 보낸다.
 */
import type { ChatProfile, ConsultAmounts, ConsultProfile, ConsultProfileBody, HomeStatus, LoanValues } from "@/lib/api";

export type Tri = "yes" | "no" | "unknown";

export interface SurveyAnswers {
  home: HomeStatus | null; // null = 아직 안 고름(필수)
  head: Tri | null; // 필수
  first: Tri | null;
  under30: "yes" | "no" | null;
  assets: Tri | null;
  newlywed: boolean;
  newborn: boolean;
  singleParent: boolean;
  dual: boolean;
  kids: number;
  fraud: boolean;
  youth: boolean;
  disabled: boolean;
  multicultural: boolean;
  // 금액: 만원 단위 숫자 문자열("" = 안 적음)
  savings: string;
  income: string;
  mine: string;
  spouse: string;
  other: string;
}

export interface SurveyConsent {
  situation: boolean;
  amounts: boolean;
  sensitive: boolean;
}

export const EMPTY_ANSWERS: SurveyAnswers = {
  home: null,
  head: null,
  first: null,
  under30: null,
  assets: null,
  newlywed: false,
  newborn: false,
  singleParent: false,
  dual: false,
  kids: 0,
  fraud: false,
  youth: false,
  disabled: false,
  multicultural: false,
  savings: "",
  income: "",
  mine: "",
  spouse: "",
  other: "",
};

export const NO_CONSENT: SurveyConsent = { situation: false, amounts: false, sensitive: false };

const triToBool = (t: Tri | null): boolean | null => (t === "yes" ? true : t === "no" ? false : null);
const boolToTri = (b: boolean | null): Tri => (b === true ? "yes" : b === false ? "no" : "unknown");
const MAN = 10_000;
/** 만원 글 → 원. 비었거나 숫자가 아니면 null(쉼표는 지운다: "1,500"이 NaN으로 서버에 가지 않게) */
const toWon = (man: string): number | null => {
  const n = Number(man.replaceAll(",", "").trim());
  return man.trim() === "" || !Number.isFinite(n) ? null : Math.round(n * MAN);
};
const toMan = (won: number | null): string => (won == null ? "" : String(Math.round(won / MAN)));

/** 필수: 보유 주택, 세대주(모름도 답), 모은 돈, 연소득. 빠진 것의 이름 목록 */
export function missingRequired(a: SurveyAnswers): string[] {
  const out: string[] = [];
  if (!a.home) out.push("보유 주택");
  if (!a.head) out.push("세대주");
  if (a.savings.trim() === "") out.push("모은 돈");
  if (a.income.trim() === "") out.push("연소득");
  return out;
}

export const isComplete = (a: SurveyAnswers) => missingRequired(a).length === 0;

/** 맞벌이·신혼이면 본인·배우자 소득 칸(상품 판정에 필요) */
export const needsEachIncome = (a: SurveyAnswers) => a.dual || a.newlywed;

export function amountsOf(a: SurveyAnswers): ConsultAmounts {
  return {
    savings: toWon(a.savings),
    annual_income: toWon(a.income),
    applicant_income: toWon(a.mine),
    spouse_income: toWon(a.spouse),
    other_monthly_payment: toWon(a.other),
  };
}

/** 서버로 보낼 본문. 모름은 null, 고르지 않은 칩은 false(해당 없음) */
export function toBody(a: SurveyAnswers, c: SurveyConsent): ConsultProfileBody {
  return {
    situation: {
      home: a.home ?? "no_home",
      household_head: triToBool(a.head),
      first_home: triToBool(a.first),
      newlywed: a.newlywed,
      newborn: a.newborn,
      children: a.kids,
      single_parent: a.singleParent,
      fraud_victim: a.fraud,
      youth_dream: a.youth,
      dual_income: a.dual,
      net_assets_ok: triToBool(a.assets),
      under30_single_head: a.under30 === "yes" ? true : a.under30 === "no" ? false : null,
    },
    sensitive: { disabled: a.disabled, multicultural: a.multicultural },
    amounts: amountsOf(a),
    save_situation: c.situation,
    // 자산·소득·민감정보 저장은 "내 상황 저장" 위에서만
    save_amounts: c.situation && c.amounts,
    save_sensitive: c.situation && c.sensitive,
  };
}

/** 서버에 저장된 설문 → 화면 값. 저장 안 한 항목(금액·민감정보)은 local(이 브라우저 값)을 그대로 */
export function fromProfile(p: ConsultProfile, local: SurveyAnswers): { answers: SurveyAnswers; consent: SurveyConsent } {
  if (!p.saved || !p.situation) return { answers: local, consent: NO_CONSENT };
  const s = p.situation;
  const amounts = p.amounts;
  return {
    answers: {
      ...local,
      home: s.home,
      head: boolToTri(s.household_head),
      first: boolToTri(s.first_home),
      under30: s.under30_single_head === true ? "yes" : s.under30_single_head === false ? "no" : null,
      assets: boolToTri(s.net_assets_ok),
      newlywed: s.newlywed,
      newborn: s.newborn,
      singleParent: s.single_parent,
      dual: s.dual_income === true,
      kids: s.children,
      fraud: s.fraud_victim,
      youth: s.youth_dream,
      ...(p.sensitive ? { disabled: p.sensitive.disabled, multicultural: p.sensitive.multicultural } : {}),
      ...(amounts
        ? {
            savings: toMan(amounts.savings),
            income: toMan(amounts.annual_income),
            mine: toMan(amounts.applicant_income),
            spouse: toMan(amounts.spouse_income),
            other: toMan(amounts.other_monthly_payment),
          }
        : {}),
    },
    consent: { situation: true, amounts: amounts != null, sensitive: p.sensitive != null },
  };
}

const HOME_LABEL: Record<HomeStatus, string> = {
  no_home: "집 없음",
  disposal_one: "1채(팔 예정)",
  one_home: "1채",
  multi: "2채 이상",
};

/** 한 줄 요약(예: "집 없음 · 세대주 · 신혼 · 자녀 1명", 마이페이지·예산 패널). 보유 주택도 안 골랐으면 null */
export function summaryOf(a: SurveyAnswers): string | null {
  if (!a.home) return null;
  const parts = [HOME_LABEL[a.home]];
  if (a.head === "yes") parts.push("세대주");
  if (a.first === "yes") parts.push("생애최초");
  if (a.newlywed) parts.push("신혼");
  if (a.newborn) parts.push("출산");
  if (a.kids > 0) parts.push(`자녀 ${a.kids}명`);
  if (a.singleParent) parts.push("한부모");
  if (a.dual) parts.push("맞벌이");
  if (a.fraud) parts.push("전세사기 피해");
  if (a.youth) parts.push("청년주택드림");
  return parts.join(" · ");
}

/** 상담 질문에 함께 보낼 입력창 값(POST /chat의 profile). 저장 동의와 상관없이 이 질문에만 쓴다 */
export function chatProfileOf(a: SurveyAnswers): ChatProfile {
  const body = toBody(a, NO_CONSENT);
  return {
    situation: {
      ...body.situation,
      ...body.sensitive,
      applicant_income: body.amounts.applicant_income,
      spouse_income: body.amounts.spouse_income,
    },
    amounts: body.amounts,
  };
}

/** 상담 답의 고치기·빠진 값 입력 칸(원 단위) → 입력창 값. 입력창이 값의 주인이라 여기에 먼저 반영하고 그 값으로 보낸다 */
export function answersWithValues(a: SurveyAnswers, v: LoanValues): SurveyAnswers {
  return {
    ...a,
    ...(v.savings != null ? { savings: toMan(v.savings) } : {}),
    ...(v.annual_income != null ? { income: toMan(v.annual_income) } : {}),
    ...(v.first_home != null ? { first: v.first_home ? ("yes" as const) : ("no" as const) } : {}),
  };
}
