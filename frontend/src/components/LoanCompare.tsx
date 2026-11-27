"use client";

import type { LoanOptions, PolicyOption } from "@/lib/api";
import { formatKrwExact } from "@/lib/colors";

/**
 * 대출별 최대 집값 비교(은행 주담대 + 정책대출, specs/003). 숫자는 모두 서버 계산(/loan/options) 그대로.
 * - 가능: 최대 집값. 가장 유리한 것에 표시
 * - 확인 필요: 조건을 확인하면 되는 값(가장 유리한 것으로 고르지 않음), 확인할 것
 * - 안 됨: 접어 두고 이유만
 * 줄을 누르면 대출 금액·금리·월 상환액·근거를 편다. 은행 줄의 자세한 계산은 부르는 쪽이 bankDetail로 준다.
 * 항목마다 따로 떨어진 상자, 펼친 항목은 검은 테두리·흰 바탕(픽셀 테마)과 점선 아래 내용으로 다음 항목과 구분한다
 * (사용자 보고 2026-11-27: 펼친 내용과 항목 사이 구분이 모호함).
 */
const POLICY_BINDING: Record<string, string> = {
  ltv: "LTV 한도에 걸림",
  limit: "상품 대출 한도에 걸림",
  dti: "DTI 한도에 걸림",
  price: "상품의 집값 상한에 걸림",
  none: "대출 없이 가능",
};

const pct = (x: number) => `${(x * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

export default function LoanCompare({
  options,
  bankDetail,
  title = "대출별 최대 집값",
}: {
  options: LoanOptions;
  bankDetail?: React.ReactNode;
  title?: string;
}) {
  const usable = options.policy.filter((p) => p.status !== "no");
  const blocked = options.policy.filter((p) => p.status === "no");
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[13px] font-semibold text-[#1d1d1f]">{title}</p>
      <ul className="flex flex-col gap-1.5">
        <li>
          <Row
            name="은행 주택담보대출"
            price={options.bank?.max_price ?? null}
            best={options.best === "bank"}
            sub={options.bank ? null : options.bank_note}
          >
            {bankDetail}
          </Row>
        </li>
        {usable.map((p) => (
          <li key={p.key}>
            <Row
              name={p.name}
              price={p.max_price}
              best={options.best === p.key}
              check={p.status === "check"}
              sub={p.max_area_m2 != null ? `전용 ${p.max_area_m2}㎡ 이하 집` : null}
            >
              <PolicyDetail p={p} />
            </Row>
          </li>
        ))}
      </ul>
      {blocked.length > 0 && (
        <details className="text-[12px] text-[#3a3a3c]">
          <summary className="cursor-pointer px-1 font-semibold text-[#0071e3]">안 되는 대출 {blocked.length}개</summary>
          <ul className="mt-1 flex flex-col gap-1 px-1">
            {blocked.map((p) => (
              <li key={p.key}>
                <b className="font-semibold text-[#1d1d1f]">{p.name}</b> · {p.reasons.join(" · ")}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Row({
  name,
  price,
  best = false,
  check = false,
  sub,
  children,
}: {
  name: string;
  price: number | null;
  best?: boolean;
  check?: boolean;
  sub?: string | null;
  children?: React.ReactNode;
}) {
  const head = (
    <span className="flex min-h-[44px] items-center justify-between gap-2 px-3 py-2 text-[13.5px]">
      <span className="flex min-w-0 flex-col">
        <span className="flex flex-wrap items-center gap-1">
          <span className={best ? "font-bold" : ""}>{name}</span>
          {best && (
            <span className="border border-[#1d1d1f] bg-[#c2ff2e] px-1 text-[10px] font-extrabold leading-[14px] text-[#1d1d1f]">가장 유리</span>
          )}
          {check && (
            <span className="border border-dashed border-[#6e6e73] px-1 text-[10px] font-bold leading-[14px] text-[#3a3a3c]">확인 필요</span>
          )}
        </span>
        {sub && <span className="text-[11.5px] text-[#6e6e73]">{sub}</span>}
      </span>
      <span className={`flex-none tabular-nums ${check ? "text-[#6e6e73]" : best ? "font-bold text-[#0058b0]" : ""}`}>
        {price != null ? formatKrwExact(price) : "–"}
      </span>
    </span>
  );
  const box = "rounded-[12px] bg-[rgba(118,118,128,0.08)]";
  if (!children) return <div className={box}>{head}</div>;
  return (
    <details
      className={`group ${box} transition-shadow open:bg-white open:shadow-[0_0_0_1.5px_#1d1d1f,3px_3px_0_#2c2c2e]`}
    >
      <summary className="flex cursor-pointer list-none items-center rounded-[12px] pr-2.5 hover:bg-black/[0.03] [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{head}</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="flex-none text-[#8e8e93] transition-transform group-open:rotate-180 group-open:text-[#1d1d1f]"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className="mx-3 flex flex-col gap-1.5 border-t border-dashed border-black/20 pb-3 pt-2.5 text-[12.5px] text-[#3a3a3c]">
        {children}
      </div>
    </details>
  );
}

function PolicyDetail({ p }: { p: PolicyOption }) {
  return (
    <>
      {p.status === "check" && (
        <div>
          <b className="font-semibold text-[#1d1d1f]">확인할 것</b>
          <ul className="list-disc pl-4">
            {p.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-1">
        {p.binding && (
          <>
            <dt>정한 한도</dt>
            <dd className="text-right font-semibold text-[#0058b0]">{POLICY_BINDING[p.binding] ?? p.binding}</dd>
          </>
        )}
        {p.loan != null && (
          <>
            <dt>최대 대출 금액</dt>
            <dd className="text-right tabular-nums">{formatKrwExact(p.loan)}</dd>
          </>
        )}
        {p.rate != null && (
          <>
            <dt>금리(연{p.years ? ` · ${p.years}년` : ""})</dt>
            <dd className="text-right tabular-nums">{pct(p.rate)}</dd>
          </>
        )}
        {p.monthly_payment != null && p.monthly_payment > 0 && (
          <>
            <dt>최대 대출 시 월 상환액</dt>
            <dd className="text-right tabular-nums">{formatKrwExact(p.monthly_payment)}</dd>
          </>
        )}
      </dl>
      {p.notes.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-[12px] text-[#6e6e73]">
          {p.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {p.sources.length > 0 && (
        <p className="flex flex-wrap gap-x-2 text-[12px]">
          {p.sources.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="text-[#0066cc] hover:underline">
              {s.title}
            </a>
          ))}
        </p>
      )}
    </>
  );
}
