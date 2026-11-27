"use client";

import { useState } from "react";

import Presence from "@/components/Presence";
import Segment from "@/components/Segment";
import { submitSurvey, useConsultProfile } from "@/lib/consultProfile";
import {
  missingRequired,
  needsEachIncome,
  type SurveyAnswers,
  type SurveyConsent,
  type Tri,
} from "@/lib/consultSurvey";

/**
 * 상담 전 설문 "내 상황"(사용자 결정 2026-11-27, 목업 2판): 한 줄에 한 질문, 글은 최소로.
 * 필수(보유 주택·세대주·모은 돈·연소득)를 채워야 "상담 시작"이 눌린다. 모르는 항목은 "모름"(계산에서 확인 필요).
 * 값은 공용 저장소(lib/consultProfile) 한 곳에 두고, 저장 동의한 만큼만 서버에 남긴다.
 */
const HOME = [
  { key: "no_home", label: "없음" },
  { key: "disposal_one", label: "1채·팔 예정" },
  { key: "one_home", label: "1채" },
  { key: "multi", label: "2채+" },
] as const;
const TRI = [
  { key: "yes", label: "예" },
  { key: "no", label: "아니오" },
  { key: "unknown", label: "모름" },
] as const;
const YN = [
  { key: "yes", label: "예" },
  { key: "no", label: "아니오" },
] as const;

export default function ConsultSurvey({ recheck = false, onDone }: { recheck?: boolean; onDone: () => void }) {
  const profile = useConsultProfile();
  const [a, setA] = useState<SurveyAnswers>(profile.answers);
  const [c, setC] = useState<SurveyConsent>(profile.consent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const put = (patch: Partial<SurveyAnswers>) => setA((x) => ({ ...x, ...patch }));
  const missing = missingRequired(a);

  const submit = async () => {
    setBusy(true);
    const msg = await submitSurvey(a, c);
    setBusy(false);
    if (msg) setError(msg);
    else onDone();
  };

  const chip = (on: boolean, label: string, toggle: () => void, sensitive = false) => (
    <button
      type="button"
      aria-pressed={on}
      onClick={toggle}
      className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12.5px] transition-colors ${
        on ? "bg-[#1d1d1f] font-semibold text-white" : "bg-[rgba(118,118,128,0.12)] text-[#1d1d1f] hover:bg-[rgba(118,118,128,0.2)]"
      }`}
    >
      {label}
      {sensitive && <span className="rounded-[3px] border border-current px-0.5 text-[9.5px] font-bold">민감</span>}
    </button>
  );

  const money = (key: "savings" | "income" | "mine" | "spouse" | "other", label: string, required = false) => (
    <Line label={label} required={required} htmlFor={`cs-${key}`}>
      <span className="flex items-baseline gap-1">
        <input
          id={`cs-${key}`}
          inputMode="numeric"
          value={a[key]}
          onChange={(e) => put({ [key]: e.target.value.replace(/[^\d]/g, "") })}
          placeholder="0"
          className="w-[7rem] border-b-[1.5px] border-black/10 bg-transparent text-right text-[15px] font-bold tabular-nums text-[#0058b0] outline-none focus:border-[#0a84ff]"
        />
        <span className="text-[12px] text-[#6e6e73]">만원</span>
      </span>
    </Line>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-1">
        <span className="text-[13px] text-[#6e6e73]">{recheck ? "바뀐 것만 고쳐 주세요." : "모르면 '모름'으로 두세요."}</span>
        {/* 필수 채운 정도: 픽셀 막대(로딩 막대와 같은 테마) */}
        <span className="flex w-24 items-center gap-1.5 text-[11px] tabular-nums text-[#6e6e73]">
          {4 - missing.length}/4
          <span className="h-1.5 flex-1 border-[1.5px] border-[#1d1d1f] bg-[#f2f2f4] shadow-[2px_2px_0_#2c2c2e]" aria-hidden="true">
            <span className="block h-full bg-[#c2ff2e]" style={{ width: `${((4 - missing.length) / 4) * 100}%` }} />
          </span>
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain px-3 py-2">
        <Card title="집·세대">
          <Line label="보유 주택" required>
            <Segment label="보유 주택" options={HOME} value={a.home} onChange={(v) => put({ home: v })} />
          </Line>
          <Line label="세대주" required>
            <Segment<Tri> label="세대주" options={TRI} value={a.head} onChange={(v) => put({ head: v })} />
          </Line>
          <Line label="생애최초">
            <Segment<Tri> label="생애최초" options={TRI} value={a.first} onChange={(v) => put({ first: v })} />
          </Line>
          <Line label="만 30세 미만 단독세대주">
            <Segment<"yes" | "no"> label="만 30세 미만 단독세대주" options={YN} value={a.under30} onChange={(v) => put({ under30: v })} />
          </Line>
        </Card>
        <Card title="가족">
          <div className="flex flex-wrap gap-1.5">
            {chip(a.newlywed, "신혼(7년)", () => put({ newlywed: !a.newlywed }))}
            {chip(a.newborn, "출산(2년)", () => put({ newborn: !a.newborn }))}
            {chip(a.singleParent, "한부모", () => put({ singleParent: !a.singleParent }))}
            {chip(a.dual, "맞벌이", () => put({ dual: !a.dual }))}
          </div>
          <Line label="자녀(만 19세 미만)">
            <span className="flex items-center gap-0.5 rounded-[10px] bg-[rgba(118,118,128,0.12)] p-0.5">
              <button type="button" aria-label="자녀 수 줄이기" onClick={() => put({ kids: Math.max(0, a.kids - 1) })} className="h-7 w-8 rounded-lg bg-white font-bold">
                −
              </button>
              <output className="min-w-9 text-center text-[13px] font-bold tabular-nums">{a.kids}명</output>
              <button type="button" aria-label="자녀 수 늘리기" onClick={() => put({ kids: Math.min(20, a.kids + 1) })} className="h-7 w-8 rounded-lg bg-white font-bold">
                +
              </button>
            </span>
          </Line>
        </Card>
        <Card title="해당하면">
          <div className="flex flex-wrap gap-1.5">
            {chip(a.fraud, "전세사기 피해", () => put({ fraud: !a.fraud }))}
            {chip(a.youth, "청년주택드림 당첨", () => put({ youth: !a.youth }))}
            {chip(a.disabled, "장애인 가구", () => put({ disabled: !a.disabled }), true)}
            {chip(a.multicultural, "다문화 가구", () => put({ multicultural: !a.multicultural }), true)}
          </div>
        </Card>
        <Card title="자산·소득">
          {money("savings", "모은 돈", true)}
          {money("income", "연소득(부부)", true)}
          {needsEachIncome(a) && (
            <>
              {money("mine", "본인 연소득")}
              {money("spouse", "배우자 연소득")}
            </>
          )}
          {money("other", "다른 대출(월)")}
          <Line label="순자산 5.11억 이하">
            <Segment<Tri> label="순자산 5.11억 이하" options={TRI} value={a.assets} onChange={(v) => put({ assets: v })} />
          </Line>
        </Card>
        <Card title="저장">
          <Check checked={c.situation} onChange={(v) => setC({ situation: v, amounts: v && c.amounts, sensitive: v && c.sensitive })}>
            내 상황
          </Check>
          <Check
            checked={c.amounts}
            disabled={!c.situation || !profile.amountsSavingAvailable}
            onChange={(v) => setC({ ...c, amounts: v })}
          >
            자산·소득(암호화)
          </Check>
          <Check checked={c.sensitive} disabled={!c.situation} onChange={(v) => setC({ ...c, sensitive: v })}>
            민감정보
          </Check>
          <p className="text-[11.5px] text-[#6e6e73]">안 고르면 로그인 중에만 · 30일 미접속 시 삭제</p>
        </Card>
      </div>
      <div className="flex flex-col gap-1.5 border-t border-black/5 bg-white/70 px-3 pb-3 pt-2.5">
        <Presence value={error} render={(m, cls) => <p role="alert" className={`${cls} text-[12px] text-[#c4251b]`}>{m}</p>} />
        <button
          type="button"
          disabled={missing.length > 0 || busy}
          onClick={() => void submit()}
          className="h-11 rounded-xl border-2 border-[#1d1d1f] bg-[#0a84ff] text-[15px] font-extrabold text-white shadow-[3px_3px_0_#2c2c2e] disabled:border-[#8e8e93] disabled:bg-[#c7c7cc] disabled:shadow-none"
        >
          {busy ? "저장하는 중…" : "상담 시작"}
        </button>
        {missing.length > 0 && <span className="text-center text-[12px] text-[#6e6e73]">남은 필수: {missing.join(", ")}</span>}
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-[14px] bg-white px-3.5 py-3 shadow-[0_0_0_0.5px_rgba(0,0,0,0.06)]">
      <h3 className="text-[14px] font-extrabold">{title}</h3>
      {children}
    </section>
  );
}

/** 한 줄: 왼쪽 이름(필수면 파란 칸 점), 오른쪽 입력 */
function Line({ label, required = false, htmlFor, children }: { label: string; required?: boolean; htmlFor?: string; children: React.ReactNode }) {
  const name = (
    <span className="flex items-center gap-1 whitespace-nowrap">
      {label}
      {required && <span aria-label="필수" className="inline-block size-[5px] bg-[#0a84ff]" />}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 text-[13px] font-semibold">
      {htmlFor ? <label htmlFor={htmlFor}>{name}</label> : name}
      {children}
    </div>
  );
}

function Check({ checked, disabled = false, onChange, children }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className={`flex items-center gap-2 text-[13px] ${disabled ? "text-[#8e8e93]" : ""}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[#0a84ff]" />
      {children}
    </label>
  );
}
