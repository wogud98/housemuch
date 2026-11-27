/**
 * 질문 글에서 입력창(상담 전 설문) 값을 읽는다(사용자 결정 2026-11-27: AI가 아니라 규칙으로, 토큰을 쓰지 않음).
 * 읽은 값은 입력창에 자동으로 채우고 사용자가 확인한다. 입력창 값이 최종이다.
 * 금액: "1억 5천", "1억5천만원", "15,000만원", "1.5억", "7천" → 만원 단위 문자열.
 */
import type { SurveyAnswers } from "@/lib/consultSurvey";

/** "1억 5천만원" 같은 금액 → 만원. 금액이 아니면 null */
export function parseManwon(text: string): number | null {
  const t = text.replace(/\s+/g, "").replace(/,/g, "");
  const m = t.match(/^(?:(\d+(?:\.\d+)?)억)?(?:(\d+(?:\.\d+)?)(천|백)?만?)?원?$/);
  if (!m || (!m[1] && !m[2])) return null;
  let man = m[1] ? Number(m[1]) * 10_000 : 0;
  if (m[2]) {
    const n = Number(m[2]);
    man += m[3] === "천" ? n * 1_000 : m[3] === "백" ? n * 100 : n;
  }
  return Math.round(man);
}

// 금액 덩어리: 숫자로 시작해 억·천·백·만·원으로 이어지는 부분
const AMOUNT = String.raw`(\d[\d,.]*\s*억\s*(?:\d[\d,.]*\s*(?:천|백)?\s*만?\s*원?)?|\d[\d,.]*\s*(?:천|백)?\s*만?\s*원?)`;
const FIELDS: { key: "savings" | "income" | "other"; words: string }[] = [
  { key: "other", words: "다른\\s*대출|월\\s*상환|매달\\s*갚는|대출\\s*상환" },
  { key: "savings", words: "모은\\s*돈|모아\\s*둔\\s*돈|자산|저축|현금|목돈|가진\\s*돈|자기\\s*자본|보유\\s*자금|종잣돈" },
  { key: "income", words: "연봉|연\\s*소득|소득|부부\\s*합산|합산\\s*소득" },
];

/** 질문에서 읽은 입력창 값(읽은 것만) */
export function parseQuestion(text: string): Partial<SurveyAnswers> {
  const out: Partial<SurveyAnswers> = {};
  for (const f of FIELDS) {
    // "모은 돈 1억 5천" 또는 "모은 돈은 1억"
    const re = new RegExp(`(?:${f.words})\\s*(?:은|는|이|가|:)?\\s*(?:약|대략)?\\s*${AMOUNT}`);
    const m = text.match(re);
    if (m && out[f.key] === undefined) {
      const man = parseManwon(m[1]);
      if (man !== null && man > 0) out[f.key] = String(man);
    }
  }
  // "1억 5천 모았" 처럼 금액이 먼저 오는 모은 돈
  if (out.savings === undefined) {
    const m = text.match(new RegExp(`${AMOUNT}\\s*(?:정도\\s*)?(?:모았|모은|있어|있는데|있고|가지고)`));
    const man = m ? parseManwon(m[1]) : null;
    if (man !== null && man > 0) out.savings = String(man);
  }
  if (/생애\s*최초|처음\s*(?:사는|집)|첫\s*집/.test(text)) out.first = "yes";
  if (/신혼|결혼\s*(?:한\s*지|\d+년|예정)/.test(text)) out.newlywed = true;
  if (/출산|신생아|아기\s*(?:가|를)?\s*(?:낳|태어)|애기\s*(?:가|를)?\s*(?:낳|태어)/.test(text)) out.newborn = true;
  if (/맞벌이/.test(text)) out.dual = true;
  if (/한부모/.test(text)) out.singleParent = true;
  if (/무주택|집\s*(?:이|은)?\s*없/.test(text)) out.home = "no_home";
  const kids = text.match(/(?:자녀|아이|애)\s*(\d+)\s*(?:명|명이)/);
  if (kids) out.kids = Number(kids[1]);
  return out;
}

/** 읽은 값 중 입력창과 다른 항목(자동으로 채우고 확인받을 것) */
export function changedKeys(parsed: Partial<SurveyAnswers>, current: SurveyAnswers): (keyof SurveyAnswers)[] {
  return (Object.keys(parsed) as (keyof SurveyAnswers)[]).filter((k) => parsed[k] !== current[k]);
}
