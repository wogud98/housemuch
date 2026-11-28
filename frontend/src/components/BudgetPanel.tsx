"use client";

import { useEffect, useRef, useState } from "react";

import { FillSwatch } from "@/components/ColorSwatch";
import InfoNote from "@/components/InfoNote";
import PanelIconButton from "@/components/PanelIconButton";
import MorphBox from "@/components/MorphBox";
import ConsultSurvey from "@/components/ConsultSurvey";
import Segment from "@/components/Segment";
import { formatArea, useAreaUnit } from "@/lib/areaUnit";
import Term from "@/components/Term";
import LoanCompare from "@/components/LoanCompare";
import { fetchLoanOptions, type HousingType, type LoanEstimate, type LoanOptions, type LoanProduct } from "@/lib/api";
import { editAnswers, submitSurvey, useConsultProfile } from "@/lib/consultProfile";
import { summaryOf, type SurveyAnswers } from "@/lib/consultSurvey";
import { type AreaClass, type Affordability, CLASS_SAMPLE_CODE, overBudgetFill, SHARE_STEPS } from "@/lib/budgetMap";
import { loadBudgetInputs, saveBudgetInputs } from "@/lib/budgetInputs";
import { useColorAssist } from "@/lib/colorAssist";
import { formatKrwExact } from "@/lib/colors";
import type { TermKey } from "@/lib/glossary";
import { explainLoan, type LimitBar } from "@/lib/loanExplain";
import { affordabilityOf, bestAreaCap, bestOf, optionsRequest } from "@/lib/loanOptions";

const PRODUCTS: { key: LoanProduct; label: string }[] = [
  { key: "variable", label: "변동" },
  { key: "mixed_5y", label: "5년 혼합" },
  { key: "periodic_5y", label: "5년 주기" },
];

const BINDING_LABEL: Record<LoanEstimate["binding"], string> = {
  ltv: "LTV 한도에 걸림",
  cap: "대출 총액 한도에 걸림",
  dsr: "DSR 한도에 걸림",
  none: "대출 없이 가능",
};

const AREA_LABEL: Record<LoanEstimate["area"], string> = {
  regulated: "규제지역",
  capital: "수도권",
  local: "지방",
};

/** 만 원 단위 입력칸 → 원. 비었거나 숫자가 아니면 0 */
function manToWon(v: string): number {
  const n = Number(v.replaceAll(",", ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10_000) : 0;
}

const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits).replace(/\.0+$/, "")}%`;

/**
 * 내 예산(살 수 있는 곳 모드). 입력값은 이 화면에만 있고 서버는 저장하지 않는다.
 * 기준 지역: 지도에서 고른 동네(없으면 서울). 규정 숫자는 서버 규칙 파일(knowledge/loan/rules.json)에서 온다.
 */
export default function BudgetPanel({
  regionCode,
  regionLabel,
  housingType,
  onAffordability,
  mapCount,
  collapsed,
  onCollapsedChange,
  steps,
}: {
  regionCode: string;
  regionLabel: string;
  housingType: HousingType; // 지도에서 보는 주택 유형(정책대출 LTV·방공제가 아파트와 그 밖에서 다름)
  // 밀어 넣음(접힘). 지도 쪽이 가진다: 휴대폰 폭에서 접혀 있을 때만 범례를 보여 주려고(사용자 보고 2026-11-27)
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  steps: readonly string[]; // 살 수 있는 곳 테마의 4단계 색(휴대폰 색 설명용, lib/mapTheme budgetSteps)
  onAffordability?: (a: Affordability | null) => void; // 지도 색칠용: 구분별 최대 집값 + 면적
  mapCount?: { inside: number; total: number; level: string } | null; // 지도에서 예산 안 지역 수
}) {
  // 처음 값: 로그인해 있는 동안 이 브라우저에 남긴 입력(없으면 기본값). 이 패널은 로그인 뒤에만 열린다
  const assist = useColorAssist(); // 휴대폰 색 설명의 "없음" 칸(색 구분 돕기면 점무늬)
  const [initial] = useState(loadBudgetInputs);
  // 자산·소득과 내 정보 조건: 연동하면 상담 입력창(lib/consultProfile)과 같은 값, 아니면 이 패널만의 값(기본, 사용자 결정 2026-11-27)
  const profile = useConsultProfile();
  const [linked, setLinked] = useState(initial.linked);
  const [own, setOwn] = useState<SurveyAnswers>(initial.answers);
  const [editing, setEditing] = useState(false);
  const a = linked ? profile.answers : own;
  const setA = (next: SurveyAnswers) => (linked ? editAnswers(next) : setOwn(next));
  const { savings, income, other } = a;
  const setSavings = (v: string) => setA({ ...a, savings: v });
  const setIncome = (v: string) => setA({ ...a, income: v });
  const setOther = (v: string) => setA({ ...a, other: v });
  const areaUnit = useAreaUnit(); // 최소 면적 선택의 표기(㎡/평)
  const [rateInput, setRateInput] = useState(initial.rateInput); // 비우면 서버 기본 금리
  const [product, setProduct] = useState<LoanProduct>(initial.product);
  const [years, setYears] = useState<30 | 40>(initial.years);
  // 지도 히트맵에서 셀 거래의 최소 면적(0 = 전체). 원룸·소형 거래로 비율이 부풀려지는 것을 거를 때
  const [minArea, setMinArea] = useState<0 | 59 | 84>(initial.minArea);
  useEffect(() => {
    saveBudgetInputs({ linked, answers: own, rateInput, product, years, minArea });
  }, [linked, own, rateInput, product, years, minArea]);
  // 왼쪽으로 밀어 넣기(지도를 넓게 볼 때). 입력과 지도 색칠은 그대로 유지된다
  // 은행 주담대 + 정책대출 비교(/loan/options). 차주 유형(생애최초·서민 실수요자)은 서버가 조건에서 한 곳에서만 정한다
  const [options, setOptions] = useState<LoanOptions | null>(null);
  const result = options?.bank ?? null;
  const best = options ? bestOf(options) : null;
  const bestCap = options ? bestAreaCap(options) : null;
  const [error, setError] = useState<string | null>(null);

  // 부모 콜백이 바뀌어도 다시 계산하지 않게 ref로 들고 있는다
  const onAffordabilityRef = useRef(onAffordability);
  useEffect(() => {
    onAffordabilityRef.current = onAffordability;
  }, [onAffordability]);
  // 패널이 닫히면 지도 색칠을 시세로 되돌린다
  useEffect(() => () => onAffordabilityRef.current?.(null), []);

  // 입력이 바뀌면 0.3초 뒤 계산(타자 칠 때마다 요청하지 않게).
  // 고른 지역 1번 + 지도 색칠용으로 규제지역·수도권·지방 대표 지역 3번(같은 입력, 지역 규정만 다름).
  // 지도는 가장 유리한 대출로 칠한다: 디딤돌처럼 85㎡ 상한이 있으면 그 크기 이하 거래만 그 값까지(lib/loanOptions)
  useEffect(() => {
    const controller = new AbortController();
    const rate = rateInput.trim() === "" ? undefined : Number(rateInput) / 100;
    const t = window.setTimeout(() => {
      const base = { rate: rate !== undefined && Number.isFinite(rate) ? rate : undefined, product, years };
      const req = (region_code: string) =>
        fetchLoanOptions(optionsRequest(a, { ...base, region_code }, housingType), { signal: controller.signal });
      const classes = Object.keys(CLASS_SAMPLE_CODE) as AreaClass[];
      Promise.all(classes.map((c) => req(CLASS_SAMPLE_CODE[c])))
        .then((rs) => {
          const byClass = Object.fromEntries(classes.map((c, i) => [c, rs[i]])) as Record<AreaClass, LoanOptions>;
          onAffordabilityRef.current?.(affordabilityOf(byClass, minArea || null));
        })
        .catch(() => {
          if (!controller.signal.aborted) onAffordabilityRef.current?.(null);
        });
      req(regionCode)
        .then((o) => {
          setOptions(o);
          setError(null);
        })
        .catch((e: unknown) => {
          if (controller.signal.aborted) return;
          setError(e instanceof Error ? e.message : "계산하지 못했습니다");
        });
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(t);
    };
  }, [regionCode, a, housingType, rateInput, product, years, minArea]);

  const provisional = result?.notes.filter((n) => n.includes("예고")) ?? [];
  const stressSources = result?.sources.filter((s) => s.title.includes("스트레스")) ?? [];
  const isLocal = result?.area === "local";

  return (
    // 폭은 아래 범례(20rem)와 같게(사용자 결정 2026-11-26).
    // 틀은 누르기를 통과시키고 보이는 것(펼친 본문·접힌 손잡이)만 누를 수 있다: 접어도 틀은 본문 크기 그대로 남아,
    // 예전엔 그 투명한 틀이 오른쪽 패널의 누르기·스크롤을 모두 막았다(사용자 보고 2026-11-27)
    <div className="pointer-events-none relative w-full sm:w-[20rem]">
      {/* 밀어 넣었을 때 왼쪽 끝에 남는 손잡이: 지금 결과를 작게 보여 주고, 누르면 다시 꺼낸다.
          패널 틀이 모든 폭에서 머리 바로 아래에 붙으므로 손잡이도 늘 머리 바로 아래(머리·아래 단추 줄과 겹치지 않음) */}
      <button
        type="button"
        onClick={() => onCollapsedChange(false)}
        aria-label="내 예산 패널 꺼내기"
        aria-hidden={!collapsed}
        tabIndex={collapsed ? 0 : -1}
        className={`hm-glass absolute left-0 top-0 flex h-11 items-center gap-2 rounded-full pl-4 pr-3 text-[14px] font-medium text-[#1d1d1f] transition-[opacity,translate] duration-300 ease-[var(--hm-ease-in-out)] motion-reduce:transition-none ${
          collapsed ? "pointer-events-auto translate-x-0 opacity-100" : "-translate-x-4 opacity-0"
        }`}
      >
        내 예산
        {best && <span className="tabular-nums text-[#0058b0]">{formatKrwExact(best.maxPrice)}</span>}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6e6e73" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
      <section
        aria-label="내 예산"
        inert={collapsed}
        style={{ transform: collapsed ? "translateX(calc(-100% - 2rem))" : "translateX(0)" }}
        className={`hm-sheet pointer-events-auto flex max-h-[calc(100dvh-var(--hm-top)-5.25rem)] w-full flex-col sm:max-h-[calc(100dvh-var(--hm-top)-2rem-var(--hm-legend-h,0px)-0.75rem)] overflow-y-auto transition-[transform,opacity] duration-[450ms] ease-[var(--hm-ease-in-out)] motion-reduce:transition-none ${
          collapsed ? "opacity-0" : "opacity-100"
        }`}
      >
      <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
        <div>
          <h2 className="text-[26px] font-bold tracking-[-0.03em]">내 예산</h2>
          {/* 안내는 창 크기와 상관없이 문장마다 한 줄(줄바꿈 없이, 사용자 요청 2026-11-26) */}
          <p className="mt-0.5 flex flex-col whitespace-nowrap text-[11px] tracking-[-0.01em] text-[#6e6e73]">
            {(linked
              ? ["상담 입력과 같은 값을 써요."]
              : ["입력값은 서버에 저장하지 않습니다.", "이 브라우저에만 남고, 로그아웃하면 지워집니다."]
            ).map((line) => (
              <span key={line}>{line}</span>
            ))}
          </p>
        </div>
        <PanelIconButton
          onClick={() => onCollapsedChange(true)}
          aria-label="내 예산 패널 밀어 넣기"
          title="왼쪽으로 밀어 넣기(지도를 넓게)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </PanelIconButton>
      </div>

      {editing ? (
        <ConsultSurvey
          initial={{ answers: a, consent: profile.consent }}
          showConsent={linked}
          amountsSavingAvailable={profile.amountsSavingAvailable}
          submitLabel="적용"
          onSubmit={async (next, consent) => {
            if (linked) {
              const msg = await submitSurvey(next, consent);
              if (!msg) setEditing(false);
              return msg;
            }
            setOwn(next);
            setEditing(false);
            return null;
          }}
        />
      ) : (
      <form className="flex flex-col gap-3.5 px-4 pb-4" onSubmit={(e) => e.preventDefault()}>
        <div className="hm-group divide-y divide-black/[0.06] overflow-hidden">
          <label className="flex min-h-[46px] items-center justify-between px-4 text-[15px]">
            <span>상담 입력과 연동</span>
            <input
              type="checkbox"
              role="switch"
              checked={linked}
              onChange={(e) => setLinked(e.target.checked)}
              className="h-[31px] w-[51px] cursor-pointer appearance-none rounded-full bg-[#e9e9eb] transition-colors before:block before:size-[27px] before:translate-x-[2px] before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-[#34c759] checked:before:translate-x-[22px]"
            />
          </label>
          <MoneyRow label="모은 돈" value={savings} onChange={setSavings} />
          <MoneyRow label="연소득" value={income} onChange={setIncome} hint="부부 합산 가능" />
          <MoneyRow label="매달 갚는 다른 대출" value={other} onChange={setOther} hint="신용대출·할부 등 월 원금+이자" />
          {/* 내 정보 조건(생애최초·세대주·신혼·출산·자녀 등): 상담 입력창과 같은 부품으로 고친다 */}
          <div className="flex min-h-[46px] items-center justify-between gap-3 px-4 py-2 text-[15px]">
            <span className="min-w-0">
              <span className="block">내 정보</span>
              <span className="block truncate text-[12px] text-[#6e6e73]">{summaryOf(a) ?? "조건을 고르면 더 정확해요"}</span>
            </span>
            <button type="button" onClick={() => setEditing(true)} className="flex-none text-[13px] font-semibold text-[#0066cc] hover:underline">
              조건
            </button>
          </div>
        </div>

        <div className="hm-group divide-y divide-black/[0.06] overflow-hidden">
          <label className="flex min-h-[46px] items-center justify-between gap-2 px-4 text-[15px]">
            <span>대출 금리 (연)</span>
            <span className="flex items-center gap-1">
              <input
                inputMode="decimal"
                value={rateInput}
                // 기본 금리(한국은행)를 받기 전에는 숫자 대신 …(QA 2026-11-28: 4.0이 잠깐 보였다 바뀜)
                placeholder={result ? String(Math.round(result.rate * 10000) / 100) : "…"}
                onChange={(e) => setRateInput(e.target.value)}
                className="w-16 bg-transparent text-right tabular-nums text-[#0071e3] outline-none placeholder:text-[#0071e3]/70"
                aria-describedby="rate-note"
              />
              <span className="text-[#6e6e73]">%</span>
            </span>
          </label>
          <div className="flex items-center justify-between gap-2 px-4 py-2 text-[15px]">
            <Term k="product">금리 유형</Term>
            <Segment options={PRODUCTS} value={product} onChange={setProduct} label="금리 유형" />
          </div>
          <div className="flex items-center justify-between gap-2 px-4 py-2 text-[15px]">
            <span>
              만기 · <Term k="amortizing">원리금균등</Term>
            </span>
            <Segment
              options={[
                { key: 30, label: "30년" },
                { key: 40, label: "40년" },
              ]}
              value={years}
              onChange={setYears}
              label="만기"
            />
          </div>
          <div className="flex items-center justify-between gap-2 px-4 py-2 text-[15px]">
            <span>지도 면적</span>
            <Segment
              options={[
                { key: 0, label: "전체" },
                { key: 59, label: `${formatArea(59, areaUnit)}+` },
                { key: 84, label: `${formatArea(84, areaUnit)}+` },
              ]}
              value={minArea}
              onChange={setMinArea}
              label="지도에 셀 거래의 최소 면적"
            />
          </div>
        </div>
        {result?.rate_note && rateInput.trim() === "" && (
          <p id="rate-note" className="-mt-2 flex flex-col whitespace-nowrap px-1 text-[11px] text-[#6e6e73]">
            <span>기본 금리 {pct(result.rate, 2)}</span>
            <span>{result.rate_note}</span>
          </p>
        )}

        {/* 결과(금액·설명·오류)가 생기고 바뀔 때 높이가 자연스럽게(MorphBox, 2026-11-26) */}
        <MorphBox stateKey="result" auto fill>
        <div className="hm-group flex flex-col gap-2 px-4 py-3.5" aria-live="polite">
          <p className="text-[13px] text-[#6e6e73]">
            {regionLabel} 기준 ·{" "}
            {!result ? "…" : result.area === "regulated" ? <Term k="regulated">규제지역</Term> : AREA_LABEL[result.area]}
          </p>
          <p className="text-[13px] text-[#6e6e73]">살 수 있는 최대 집값</p>
          <p className="text-[30px] font-bold leading-tight tracking-[-0.03em] tabular-nums">
            {!options ? "계산 중…" : best ? `${formatKrwExact(best.maxPrice)}원` : "–"}
          </p>
          {best && (
            <p className="text-[13px] font-semibold text-[#0058b0]">
              {best.name}
              {bestCap != null && ` · 전용 ${bestCap}㎡ 이하 집`}
            </p>
          )}
          {options && !best && <p className="text-[13px] text-[#3a3a3c]">지금 조건으로 바로 되는 대출이 없어요.</p>}
          {error && (
            <p role="alert" className="text-[13px] text-[#c0392b]">
              {error}
            </p>
          )}
          {options && (
            <LoanCompare
              options={options}
              bankDetail={
                result && (
            <>
              <p className="text-[13px] font-semibold text-[#0058b0]">{BINDING_LABEL[result.binding]}</p>
              <WhyThisAmount result={result} savings={manToWon(savings)} />
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-1.5 text-[14px]">
                <dt className="text-[#3a3a3c]">모은 돈</dt>
                <dd className="text-right tabular-nums">{formatKrwExact(manToWon(savings))}</dd>
                <dt className="text-[#3a3a3c]">최대 대출 금액</dt>
                <dd className="text-right font-semibold tabular-nums">{formatKrwExact(result.loan)}</dd>
                {/* 설명이 길어 한 줄에 두면 오른쪽 숫자 칸이 (!) 버튼을 덮는다 → 두 줄로 */}
                <dt className="col-span-2 text-[#3a3a3c]">
                  DSR 계산 금리 ={" "}
                  <span className="whitespace-nowrap">
                    금리 + {isLocal ? <Term k="localStress">지방 스트레스 금리</Term> : <Term k="stress">스트레스 금리</Term>}
                    {provisional.length > 0 && (
                      <InfoNote
                        title="확인이 필요한 규정"
                        lines={[
                          "수도권·규제지역 밖 주담대는 '산출된 스트레스 금리의 50%'를 2026년 12월 31일까지 적용한다는 행정지도 변경 예고가 있습니다.",
                          "2026년 산출값을 아직 확인하지 못해, 2025년 하반기 값(0.75%)을 임시로 씁니다.",
                        ]}
                        sources={stressSources}
                      />
                    )}
                  </span>
                </dt>
                <dd className="col-span-2 -mt-1 text-right tabular-nums">
                  {pct(result.rate, 2)} + {pct(result.stress_rate, 2)} = {pct(result.dsr_rate, 2)}
                </dd>
                <dt className="text-[#3a3a3c]">최대 대출 시 월 상환액</dt>
                <dd className="text-right tabular-nums">{formatKrwExact(result.monthly_payment)}</dd>
              </dl>
              <details className="mt-1 text-[12px] text-[#3a3a3c]">
                <summary className="cursor-pointer font-semibold text-[#0071e3]">근거 · 출처 {result.sources.length}건</summary>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {result.sources.map((s) => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noreferrer" className="text-[#0066cc] hover:underline">
                        {s.title}
                      </a>
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[#6e6e73]">
                  규정 기준일 {result.as_of} · 규칙 버전 {result.rules_version}
                </p>
              </details>
            </>
                )
              }
            />
          )}
          {options && (
            <p className="flex flex-col text-[12px] text-[#6e6e73]">
              <span>입력한 조건으로 계산했습니다.</span>
              <span>실제 대출 한도는 금융기관 심사로 정해집니다.</span>
            </p>
          )}
        </div>
        </MorphBox>
        {/* 지도 색 설명: 컴퓨터 화면은 아래 범례에 같은 내용이 있어 숨기고(중복, 사용자 요청 2026-11-26),
            범례가 없는 휴대폰에서만 보인다 */}
        <div className="flex flex-col gap-1.5 px-1 text-[12px] text-[#3a3a3c] sm:hidden">
          <span className="font-semibold text-[#1d1d1f]">지도 색: 최근 1년 거래 중 내 최대 집값 이하로 팔린 비율</span>
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="flex items-center gap-1">
              <FillSwatch fill={overBudgetFill(assist)} className="size-3 flex-none rounded-sm" />
              없음
            </span>
            {SHARE_STEPS.map((st, i) => (
              <span key={st.label} className="flex items-center gap-1">
                <FillSwatch fill={{ color: steps[i] }} className="size-3 flex-none rounded-sm" />
                {st.label}
              </span>
            ))}
          </span>
          {mapCount && (
            <span className="text-[13px] text-[#1d1d1f]">
              예산 안 거래가 있는 {mapCount.level} <b className="tabular-nums">{mapCount.inside.toLocaleString("ko-KR")}</b>곳 /{" "}
              {mapCount.total.toLocaleString("ko-KR")}곳
            </span>
          )}
          {/* 문장마다 한 줄(휴대폰 폭에서 문장 중간에 끊기지 않게 짧게) */}
          <span className="flex flex-col whitespace-nowrap text-[#6e6e73]">
            <span>지역 규정(규제지역·수도권·지방)으로 계산합니다.</span>
            <span>거래가 5건 미만인 곳은 칠하지 않습니다.</span>
            <span>동네를 누르면 그 지역 규정으로 다시 계산합니다.</span>
          </span>
        </div>
      </form>
      )}
      </section>
    </div>
  );
}

function MoneyRow({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  return (
    <label className="flex min-h-[46px] items-center justify-between gap-2 px-4 py-1.5 text-[15px]">
      <span className="flex min-w-0 flex-col whitespace-nowrap">
        {label}
        {hint && <span className="whitespace-nowrap text-[11px] text-[#6e6e73]">{hint}</span>}
      </span>
      <span className="flex items-center gap-1">
        <input
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ""))}
          className="w-20 bg-transparent text-right tabular-nums text-[#0071e3] outline-none"
        />
        <span className="whitespace-nowrap text-[#6e6e73]">만원</span>
      </span>
    </label>
  );
}

const BAR_TERM: Record<LimitBar["key"], TermKey> = { ltv: "ltv", cap: "cap", dsr: "dsr" };

/** "왜 이 금액인가요?": 걸린 한도의 이유 한 문장 + 계산식 + 세 한도 비교 막대 + 늘리는 방법 */
function WhyThisAmount({ result, savings }: { result: LoanEstimate; savings: number }) {
  const e = explainLoan(result, savings);
  const top = Math.max(...e.bars.map((b) => b.amount), 1);
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-[#f2f2f7] px-3 py-3">
      <p className="text-[12px] font-semibold text-[#3a3a3c]">왜 이 금액인가요?</p>
      <p className="text-[13px] leading-relaxed text-[#1d1d1f]">{e.headline}</p>
      {e.formula && (
        <p className="rounded-lg bg-white px-2.5 py-1.5 text-[12px] tabular-nums text-[#3a3a3c]">{e.formula}</p>
      )}
      <div className="flex flex-col gap-1.5" role="list" aria-label="세 한도 비교: 가장 작은 한도로 대출액이 정해집니다">
        {e.bars.map((b) => (
          <div key={b.key} role="listitem" className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 text-[12px]">
            <span className={b.binding ? "font-semibold text-[#0058b0]" : "text-[#3a3a3c]"}>
              <Term k={BAR_TERM[b.key]}>{b.label}</Term>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-black/[0.06]">
                <span
                  className={`block h-full rounded-full transition-[width] duration-[450ms] ease-[var(--hm-ease-in-out)] motion-reduce:transition-none ${b.binding ? "bg-[#0a84ff]" : "bg-[#aeaeb2]"}`}
                  style={{ width: `${Math.max(2, (b.amount / top) * 100)}%` }}
                />
              </span>
              <span className={`w-[5.5rem] shrink-0 text-right tabular-nums ${b.binding ? "font-semibold text-[#0058b0]" : "text-[#6e6e73]"}`}>
                {formatKrwExact(b.amount)}
              </span>
            </span>
          </div>
        ))}
        <p className="text-[11px] text-[#6e6e73]">세 한도 중 가장 작은 금액(파란 막대)까지 빌릴 수 있습니다.</p>
      </div>
      {e.levers.length > 0 && (
        <ul className="flex list-disc flex-col gap-0.5 pl-4 text-[12px] text-[#3a3a3c]">
          {e.levers.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
