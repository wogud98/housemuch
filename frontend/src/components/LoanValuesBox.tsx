"use client";

/**
 * 상담 답변 아래 대출 계산 값 상자(상담 개선 3단계).
 * - "이렇게 이해했어요": 재리가 받은 값을 칸으로 보여 주고, [고치기]로 직접 고친다.
 * - 되물을 때: 빠진 값만 입력 칸으로(생애최초만 빠졌으면 네/아니요 단추).
 * 입력 칸으로 보낸 값은 서버가 AI로 다시 읽지 않고 그대로 계산한다(값을 잘못 읽을 일이 없음).
 */
import { useId, useState } from "react";

import MorphBox from "@/components/MorphBox";
import SegIndicator from "@/components/SegIndicator";

import type { LoanKey, LoanValues, UnderstoodValue } from "@/lib/api";
import { FIELD_LABEL, buildValues, formatWon, initialForm, manwonToWon, type FormState } from "@/lib/loanForm";

const ALL_KEYS: LoanKey[] = ["region_name", "savings", "annual_income", "first_home"];

type Send = (text: string, values: LoanValues) => void;

function UnderstoodRow({
  understood,
  editable,
  busy,
  onSend,
}: {
  understood: UnderstoodValue[];
  editable: boolean;
  busy: boolean;
  onSend: Send;
}) {
  const [editing, setEditing] = useState(false);
  if (understood.length === 0) return null;
  return (
    // 고치기 칸이 열리고 닫힐 때 높이가 자연스럽게 바뀌도록(MorphBox, 2026-11-26)
    <MorphBox stateKey={String(editing && editable)} auto fill radius={12}>
    <div className="flex flex-col gap-2 rounded-[12px] bg-[rgba(118,118,128,0.08)] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-[#6e6e73]">이렇게 이해했어요</span>
        {editable && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={busy}
            className="rounded-[8px] px-2 py-1 text-[13px] font-semibold text-[#0066cc] hover:bg-[rgba(0,113,227,0.08)] disabled:opacity-40"
          >
            고치기
          </button>
        )}
      </div>
      {/* 고치기 칸은 마지막 답에서만: 새 답이 오면(editable=false) 지난 답의 칸은 닫힌 것으로(낡은 값 전송 방지, 2026-11-26 검토) */}
      {editing && editable ? (
        <ValuesForm
          keys={ALL_KEYS}
          initial={initialForm(understood)}
          busy={busy}
          submitLabel="이 값으로 다시 계산"
          onCancel={() => setEditing(false)}
          onSend={(text, values) => {
            setEditing(false);
            onSend(text, values);
          }}
        />
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {understood.map((u) => (
            <li key={u.key} className="rounded-full bg-white px-2.5 py-1 text-[13px] shadow-[0_0_0_0.5px_rgba(0,0,0,0.08)]">
              <span className="text-[#6e6e73]">{u.label}</span> <span className="font-semibold">{u.display}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
    </MorphBox>
  );
}

/** 되물을 때: 빠진 값만. 생애최초 하나만 빠졌으면 네/아니요 단추 */
function MissingBox({
  missing,
  understood,
  busy,
  onSend,
}: {
  missing: LoanKey[];
  understood: UnderstoodValue[];
  busy: boolean;
  onSend: Send;
}) {
  if (missing.length === 1 && missing[0] === "first_home") {
    return (
      <div className="flex gap-2" role="group" aria-label="생애최초 주택 구입인가요">
        {[true, false].map((yes) => (
          <button
            key={String(yes)}
            type="button"
            disabled={busy}
            onClick={() => onSend(yes ? "네" : "아니요", { first_home: yes })}
            className="min-h-11 flex-1 rounded-[12px] bg-[#0071e3] px-3 text-[15px] font-semibold text-white hover:bg-[#0077ed] disabled:opacity-40 data-[no=true]:bg-[rgba(118,118,128,0.12)] data-[no=true]:text-[#1d1d1f]"
            data-no={!yes}
          >
            {yes ? "네, 처음이에요" : "아니요"}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="rounded-[12px] bg-[rgba(118,118,128,0.08)] px-3 py-2.5">
      <ValuesForm keys={missing} initial={initialForm(understood)} busy={busy} submitLabel="계산하기" onSend={onSend} />
    </div>
  );
}

function ValuesForm({
  keys,
  initial,
  busy,
  submitLabel,
  onSend,
  onCancel,
}: {
  keys: LoanKey[];
  initial: FormState;
  busy: boolean;
  submitLabel: string;
  onSend: Send;
  onCancel?: () => void;
}) {
  const [form, setForm] = useState<FormState>(initial);
  const id = useId();
  const built = buildValues(form, keys);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (built && !busy) onSend(built.text, built.values);
      }}
    >
      {keys.map((k) =>
        k === "first_home" ? (
          <fieldset key={k} className="flex items-center justify-between gap-2">
            <legend className="float-left text-[13px] font-semibold">생애최초 주택 구입</legend>
            {/* 네/아니요: 흰 하이라이트가 미끄러져 옮겨 감(사이트 선택 단추 hm-seg + SegIndicator) */}
            <div role="radiogroup" aria-label="생애최초 주택 구입" className="hm-seg hm-seg-slide flex p-[2px]">
              <SegIndicator watch={form.first_home} />
              {[true, false].map((yes) => (
                <button
                  key={String(yes)}
                  type="button"
                  role="radio"
                  aria-checked={form.first_home === yes}
                  onClick={() => set("first_home", yes)}
                  className="hm-seg-item min-h-9 px-3.5 text-[13px] font-semibold"
                >
                  {yes ? "네" : "아니요"}
                </button>
              ))}
            </div>
          </fieldset>
        ) : (
          <div key={k} className="flex flex-col gap-1">
            <label htmlFor={`${id}-${k}`} className="text-[13px] font-semibold">
              {FIELD_LABEL[k]}
            </label>
            <div className="flex items-center gap-2">
              <input
                id={`${id}-${k}`}
                value={form[k]}
                onChange={(e) => set(k, e.target.value)}
                inputMode={k === "region_name" ? "text" : "numeric"}
                placeholder={k === "region_name" ? "예: 경기도 구리시" : k === "savings" ? "예: 15000" : "예: 7000"}
                maxLength={k === "region_name" ? 50 : 9} // 금액은 만 원 단위 9자리(1조 원)까지: 서버 범위와 맞춤
                autoComplete="off"
                className="h-10 min-w-0 flex-1 rounded-[10px] bg-white px-3 text-[15px] shadow-[0_0_0_0.5px_rgba(0,0,0,0.12)] outline-none focus:shadow-[0_0_0_2px_#0071e3]"
              />
              {k !== "region_name" && <span className="flex-none text-[13px] text-[#6e6e73]">만 원</span>}
            </div>
            {k !== "region_name" && manwonToWon(form[k]) !== null && (
              <span className="text-[12px] text-[#6e6e73]">= {formatWon(manwonToWon(form[k]) as number)}</span>
            )}
          </div>
        ),
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className="min-h-10 rounded-[10px] px-3 text-[14px] font-semibold text-[#3a3a3c]">
            취소
          </button>
        )}
        <button
          type="submit"
          disabled={!built || busy}
          className="min-h-10 rounded-[10px] bg-[#0071e3] px-4 text-[14px] font-semibold text-white disabled:opacity-40"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

const LoanValuesBox = { Understood: UnderstoodRow, Missing: MissingBox };
export default LoanValuesBox;
