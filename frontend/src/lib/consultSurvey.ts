/**
 * 상담 전 설문 "내 정보"의 화면 값 ↔ 서버 값 규칙(한 곳, 순수 함수). specs/003 6-1.
 * 화면은 "예/아니요/모름", 금액은 만원 문자열로 들고, 서버(/me/consult-profile)·계산(/loan/options)에는 이 규칙으로 바꿔 보낸다.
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

/** 저장 동의: "내 정보 저장" 하나(자산·소득은 암호화, 키가 있을 때). 민감정보는 저장하지 않는다(2026-11-28) */
export interface SurveyConsent {
  situation: boolean;
  amounts: boolean; // 자산·소득도 저장됐는가(= 동의 + 서버에 암호화 키가 있음)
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

export const NO_CONSENT: SurveyConsent = { situation: false, amounts: false };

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
    amounts: amountsOf(a),
    save_situation: c.situation,
    // 자산·소득 저장은 "내 정보 저장" 위에서만
    save_amounts: c.situation && c.amounts,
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
    consent: { situation: true, amounts: amounts != null },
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
      disabled: a.disabled, // 민감정보는 저장하지 않지만 이번 계산에는 쓴다(로그인 중에만)
      multicultural: a.multicultural,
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

/**
 * 서로 맞지 않는 답을 맞춘다(사용자 요청 2026-11-28: 한 칸이 다른 칸과 반대되면 고려). 방금 고친 칸(next에서 바뀐 칸)이 이긴다.
 * 근거: 생애최초 = 세대원 모두 집을 가진 적 없음(집이 있으면 아님), 단독세대주 = 세대원 없이 혼자인 세대주
 * (신혼·맞벌이·한부모·자녀와 함께일 수 없음), 한부모는 배우자가 없음(신혼·맞벌이와 함께일 수 없음), 출산·한부모는 자녀가 있음.
 * notes: 무엇을 왜 바꿨는지 한 문장씩(화면에 알림).
 */
export function reconcile(prev: SurveyAnswers, next: SurveyAnswers): { answers: SurveyAnswers; notes: string[] } {
  // 한 규칙이 바꾼 칸이 다른 규칙과 또 어긋날 수 있어(예: 단독세대주 → 자녀 0 → 출산 빼기) 더 바뀌지 않을 때까지 되풀이
  // (코드 리뷰 2026-11-28: 한 번만 돌면 다시 맞출 때 결과가 달라졌다)
  const notes: string[] = [];
  let before = prev;
  let cur = next;
  for (let i = 0; i < 4; i++) {
    const r = reconcileOnce(before, cur);
    for (const n of r.notes) if (!notes.includes(n)) notes.push(n);
    const same = (Object.keys(cur) as (keyof SurveyAnswers)[]).every((k) => cur[k] === r.answers[k]);
    if (same) break;
    before = cur;
    cur = r.answers;
  }
  return { answers: cur, notes };
}

// 한 번 맞추기. 여러 칸이 한꺼번에 바뀌면(질문 글 자동 채움 등) 위 규칙이 먼저 이긴다(보유 주택이 생애최초보다 앞)
function reconcileOnce(prev: SurveyAnswers, next: SurveyAnswers): { answers: SurveyAnswers; notes: string[] } {
  const a = { ...next };
  const notes: string[] = [];
  const changed = (k: keyof SurveyAnswers) => prev[k] !== next[k];
  const family = (x: SurveyAnswers) => x.newlywed || x.dual || x.singleParent || x.kids > 0;
  const owns = (h: HomeStatus | null) => h === "one_home" || h === "multi" || h === "disposal_one";

  if (changed("home") && owns(a.home) && a.first === "yes") {
    a.first = "no";
    notes.push("집이 있어 생애최초를 '아니요'로 바꿨어요.");
  }
  if (changed("first") && a.first === "yes" && owns(a.home)) {
    a.home = "no_home";
    notes.push("생애최초라 보유 주택을 '없음'으로 바꿨어요.");
  }
  if (changed("under30") && a.under30 === "yes") {
    const before = { ...a };
    if (a.head !== "yes") a.head = "yes";
    Object.assign(a, { newlywed: false, dual: false, singleParent: false, newborn: false, kids: 0 });
    if (before.head !== "yes" || family(before)) notes.push("단독세대주(혼자인 세대주)라 세대주 '예', 가족 항목은 비웠어요.");
  }
  if (changed("head") && a.head !== "yes" && a.under30 === "yes") {
    // 세대주가 아니면 단독세대주도 아니고, 세대주인지 모르면 단독세대주인지도 알 수 없다(코드 리뷰 2026-11-28)
    if (a.head === "no") {
      a.under30 = "no";
      notes.push("세대주가 아니어서 단독세대주를 '아니요'로 바꿨어요.");
    } else {
      a.under30 = null;
      notes.push("세대주인지 몰라 단독세대주 답을 비웠어요.");
    }
  }
  const familyNow = (["newlywed", "dual", "singleParent", "kids"] as const).some((k) => changed(k)) && family(a);
  if (familyNow && a.under30 === "yes") {
    a.under30 = "no";
    notes.push("가족이 있어 단독세대주를 '아니요'로 바꿨어요.");
  }
  if (changed("singleParent") && a.singleParent && (a.newlywed || a.dual)) {
    Object.assign(a, { newlywed: false, dual: false });
    notes.push("한부모라 신혼·맞벌이를 뺐어요.");
  }
  if ((changed("newlywed") || changed("dual")) && (a.newlywed || a.dual) && a.singleParent) {
    a.singleParent = false;
    notes.push("배우자가 있어 한부모를 뺐어요.");
  }
  if ((changed("newborn") || changed("singleParent")) && (a.newborn || a.singleParent) && a.kids === 0) {
    a.kids = 1;
    notes.push("자녀를 1명으로 맞췄어요.");
  }
  if (changed("kids") && a.kids === 0 && (a.newborn || a.singleParent)) {
    Object.assign(a, { newborn: false, singleParent: false });
    notes.push("자녀가 없어 출산·한부모를 뺐어요.");
  }
  return { answers: a, notes };
}
