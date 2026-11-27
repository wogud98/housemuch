/**
 * 질문 글에서 입력창(상담 전 설문) 값을 읽는다(사용자 결정 2026-11-27: AI가 아니라 규칙으로, 토큰을 쓰지 않음).
 * 읽은 값은 입력창에 자동으로 채우고 사용자가 확인한다. 입력창 값이 최종이다.
 * 금액: "1억 5천", "1억5천만원", "15,000만원", "1.5억", "7천" → 만원 단위 문자열.
 */
import type { SurveyAnswers } from "@/lib/consultSurvey";

/** "1억 5천만원" 같은 금액 → 만원. 금액이 아니면 null */
export function parseManwon(text: string): number | null {
  const t = text.replace(/\s+/g, "").replace(/,/g, "");
  // 억 + (천)(백)(나머지) + 만: "1억 3천5백만원", "3천5백", "7천", "15000만원"
  const m = t.match(/^(?:(\d+(?:\.\d+)?)억)?(?:(\d+(?:\.\d+)?)천)?(?:(\d+(?:\.\d+)?)백)?(\d+(?:\.\d+)?)?만?원?$/);
  if (!m || (!m[1] && !m[2] && !m[3] && !m[4])) return null;
  const n = (i: number) => (m[i] ? Number(m[i]) : 0);
  return Math.round(n(1) * 10_000 + n(2) * 1_000 + n(3) * 100 + n(4));
}

// 금액 덩어리: 숫자로 시작해 억·천·백·만·원으로 이어지는 부분
const AMOUNT = String.raw`(\d[\d,.]*\s*억\s*(?:\d[\d,.]*\s*천)?\s*(?:\d[\d,.]*\s*백)?\s*(?:\d[\d,.]*)?\s*만?\s*원?|\d[\d,.]*\s*천\s*(?:\d[\d,.]*\s*백)?\s*만?\s*원?|\d[\d,.]*\s*(?:천|백)?\s*만?\s*원?)`;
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
  // 사실을 말할 때만 읽는다: 뒤에 부정("아니에요·아니고·않·없")이 오거나 상품 이름("신생아 특례", "신혼부부 전용 대출")이면 읽지 않는다
  if (fact(text, /생애\s*최초|처음\s*(?:사는|집)|첫\s*집/)) out.first = "yes";
  if (fact(text, /신혼|결혼\s*(?:한\s*지|\d+년|예정)/)) out.newlywed = true;
  if (fact(text, /출산|신생아|아기\s*(?:가|를)?\s*(?:낳|태어)|애기\s*(?:가|를)?\s*(?:낳|태어)/)) out.newborn = true;
  if (fact(text, /맞벌이/)) out.dual = true;
  if (fact(text, /한부모/)) out.singleParent = true;
  if (/무주택|집\s*(?:이|은)?\s*없/.test(text)) out.home = "no_home";
  const kids = text.match(/(?:자녀|아이|애)\s*(\d+)\s*(?:명|명이)/);
  if (kids) out.kids = Number(kids[1]);
  return out;
}

// 낱말 바로 뒤(조사·꾸밈 몇 글자 안)에 부정이 오면 사실이 아니다
const NEGATED = /^\s*(?:\S{0,6}?\s*)?(?:아니|아닌|아님|아냐|아녜|않|없|안\s)/;
// 상품·제도 이름으로 쓴 경우(조건을 묻는 말): "신생아 특례", "신혼부부 전용", "생애최초 대출 조건"
const PRODUCT = /^\s*(?:부부\s*)?(?:특례|전용|대출|디딤돌|조건|요건|기준|혜택|우대)/;

function fact(text: string, word: RegExp): boolean {
  const re = new RegExp(word.source, "g");
  for (const m of text.matchAll(re)) {
    const after = text.slice((m.index ?? 0) + m[0].length);
    if (!NEGATED.test(after) && !PRODUCT.test(after)) return true;
  }
  return false;
}

/** 읽은 값 중 입력창과 다른 항목(자동으로 채우고 확인받을 것) */
export function changedKeys(parsed: Partial<SurveyAnswers>, current: SurveyAnswers): (keyof SurveyAnswers)[] {
  return (Object.keys(parsed) as (keyof SurveyAnswers)[]).filter((k) => parsed[k] !== current[k]);
}
