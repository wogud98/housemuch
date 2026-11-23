/**
 * 대출 계산 결과를 사람이 읽는 이유로 풀어 쓴다("왜 이 금액인가요?").
 * 숫자는 모두 서버 계산 결과(LoanEstimate)에서 가져오고, 여기서는 설명 문장과 비교 막대 값만 만든다.
 */
import type { LoanEstimate } from "@/lib/api";
import { formatKrwExact } from "@/lib/colors";

export interface LimitBar {
  key: "ltv" | "cap" | "dsr";
  label: string; // "LTV 40%"
  amount: number; // 그 한도로 빌릴 수 있는 금액(원)
  binding: boolean; // 가장 작은(걸린) 한도
}

export interface Explanation {
  headline: string; // 한 문장 이유
  formula: string | null; // 계산식 한 줄
  bars: LimitBar[]; // 세 한도 비교(최대 집값 기준)
  levers: string[]; // 무엇을 바꾸면 늘어나나
}

const won = (n: number) => `${formatKrwExact(n)}원`;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function explainLoan(r: LoanEstimate, savings: number): Explanation {
  const ltvAmount = Math.floor(r.max_price * r.ltv_rate);
  const bars: LimitBar[] = [{ key: "ltv", label: `LTV ${pct(r.ltv_rate)}`, amount: ltvAmount, binding: r.binding === "ltv" }];
  if (r.loan_cap !== null) bars.push({ key: "cap", label: "대출 총액 한도", amount: r.loan_cap, binding: r.binding === "cap" });
  bars.push({ key: "dsr", label: `DSR ${pct(r.dsr_ratio)}`, amount: r.dsr_limit, binding: r.binding === "dsr" });

  if (r.binding === "none") {
    return {
      headline: "대출 없이 모은 돈으로 살 수 있는 금액입니다. 소득으로 갚을 수 있는 대출이 없어 대출을 더하지 않았습니다.",
      formula: null,
      bars,
      levers: ["매달 갚는 다른 대출을 줄이거나 소득이 늘면 대출을 더할 수 있습니다."],
    };
  }
  if (r.binding === "ltv") {
    const own = 1 - r.ltv_rate;
    return {
      headline: `집값의 ${pct(r.ltv_rate)}까지만 빌릴 수 있어, 나머지 ${pct(own)}를 모은 돈으로 내야 합니다. 모은 돈 ${won(savings)}이 ${pct(own)}가 되는 집이 최대입니다.`,
      formula: `${won(savings)} ÷ ${pct(own)} = ${won(r.max_price)} → 최대 대출 ${won(r.loan)}`,
      bars,
      levers: [
        "소득·금리·만기를 바꿔도 이 금액은 그대로입니다(LTV가 먼저 막고 있어서).",
        "모은 돈이 늘면 커집니다.",
        r.ltv_rate < 0.7 ? "생애최초 구입이면 LTV가 70%로 올라갑니다." : "",
      ].filter(Boolean),
    };
  }
  if (r.binding === "cap") {
    return {
      headline: `이 가격대 집은 대출 총액이 ${won(r.loan_cap ?? 0)}으로 정해져 있어, 모은 돈에 그만큼만 더할 수 있습니다.`,
      formula: `${won(savings)} + ${won(r.loan)} = ${won(r.max_price)}`,
      bars,
      levers: ["소득·금리를 바꿔도 그대로입니다. 모은 돈이 늘면 커집니다.", "수도권·규제지역에만 있는 한도입니다."],
    };
  }
  // dsr
  return {
    headline: `1년 소득의 ${pct(r.dsr_ratio)}(다른 대출 상환액 제외)로 ${r.years}년 동안 갚을 수 있는 대출이 최대 ${won(r.dsr_limit)}입니다. 금리 ${(r.dsr_rate * 100).toFixed(2)}%(스트레스 금리 포함) 기준입니다.`,
    formula: `${won(savings)} + ${won(r.loan)} = ${won(r.max_price)}`,
    bars,
    levers: [
      "소득이 늘거나 다른 대출을 줄이면 커집니다.",
      r.years < 40 ? "만기를 40년으로 늘리면 커집니다." : "",
      r.product === "variable" ? "금리를 오래 고정하는 상품(혼합형·주기형)은 스트레스 금리가 덜 붙어 조금 커집니다." : "",
    ].filter(Boolean),
  };
}
