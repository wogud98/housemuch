"use client";

import { useEffect, useRef, useState } from "react";

import LoginLink from "@/components/LoginLink";
import ProviderLogo from "@/components/ProviderLogo";
import ChatRating from "@/components/ChatRating";
import ConsultSurvey from "@/components/ConsultSurvey";
import JaeriImg from "@/components/JaeriImg";
import LoanCompare from "@/components/LoanCompare";
import LoanValuesBox from "@/components/LoanValuesBox";
import {
  ApiError,
  type ChatCalc,
  type ChatProfile,
  type ChatReply,
  type ChatStage,
  type LoanValues,
  postChatStream,
} from "@/lib/api";
import { markChatActivity, markReplyArrived, setChatHasHistory, setChatWorking, POSE_ALT, poseForReply, poseForStage, setChatRemaining, formatHm, nextQuotaReset } from "@/lib/assistant";
import { confirmUnchanged, editAnswers, submitSurvey, useConsultProfile } from "@/lib/consultProfile";
import { answersWithValues, chatProfileOf, isComplete, type SurveyAnswers } from "@/lib/consultSurvey";
import { changedKeys, parseQuestion } from "@/lib/questionValues";

/** 입력창을 띄운 이유: 질문을 받아서(값을 채우고 확인) 또는 내 정보 고치기 */
type SurveyFor =
  | { kind: "ask"; text: string; answers: SurveyAnswers; changed: (keyof SurveyAnswers)[]; recheck: boolean }
  | { kind: "edit"; recheck: boolean };
import { isReady, refreshMe, useMe } from "@/lib/session";
import { parseAnswer } from "@/lib/chatText";
import { formatKrwExact } from "@/lib/colors";

type Msg = { role: "user"; text: string } | { role: "assistant"; reply: ChatReply } | { role: "system"; text: string };

const SUGGESTIONS = ["서울 용산구, 생애최초, 모은 돈 1억 5천, 연봉 7천이면 얼마짜리 집까지?", "계약갱신요구권은 몇 번 쓸 수 있나요?", "전세를 월세로 바꿀 때 상한은?"];
const STAGE_LABEL: Record<ChatStage, string> = {
  classify: "질문을 이해하는 중",
  calc: "대출을 계산하는 중",
  retrieve: "근거 문서를 찾는 중",
  write: "답변을 쓰는 중",
};
const CLIENT_TIMEOUT_MS = 100_000; // 서버는 90초에 멈추고 질문 수를 되돌린다. 화면은 그보다 조금 더 기다린다
const BINDING: Record<string, string> = { ltv: "LTV 한도", cap: "대출 총액 한도", dsr: "DSR 한도", none: "대출 없이" };

/**
 * 부동산 상담 패널(T-007, 시안 Chat). 반투명 패널을 오른쪽(기본)이나 왼쪽에 붙이고, 접을 수 있다.
 * 숫자는 서버 계산 결과만 보여 준다. 소득·자산은 저장하지 않으며 대화는 1시간 뒤 지워진다.
 */
export default function ChatPanel({
  side,
  onDock,
  onClose,
  askRequest = null,
}: {
  side: "left" | "right";
  onDock: (side: "left" | "right") => void;
  onClose: () => void;
  askRequest?: { id: number; text: string } | null; // 재리 말풍선에서 바로 보낸 질문
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  // 대화가 있으면 재리를 눌렀을 때 바로 이 창으로(lib/assistant hasHistory)
  useEffect(() => setChatHasHistory(messages.length > 0), [messages.length]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<ChatStage | null>(null);
  // 재리(지도 단추 줄)에도 "답 만드는 중"을 알린다. 패널이 사라지면 멈춘 것으로
  useEffect(() => {
    setChatWorking(busy, busy ? stage : null);
  }, [busy, stage]);
  useEffect(
    () => () => {
      setChatWorking(false, null);
      setChatHasHistory(false); // 계정이 바뀌어 대화가 새로 시작되면 내역 없음
    },
    [],
  );
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const t = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [busy]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [dailyLimit, setDailyLimit] = useState<number | null>(null); // 서버가 첫 답과 함께 알려 준다
  // 상담은 로그인·첫 동의를 마친 사용자만(사용자 결정 2026-11-24). 패널을 열 때 확인한다
  const me = useMe() ?? null;
  const ready = isReady(me);
  const listRef = useRef<HTMLDivElement>(null);
  // 입력창(상담 전 설문, 사용자 결정 2026-11-27): 질문을 먼저 받고, 필요하면 입력창을 띄운 뒤 입력창 값으로 답한다.
  // 입력창을 띄우는 때: 아직 안 적었을 때, 90일이 지났을 때, 질문에 적은 값이 입력창과 다를 때(자동으로 채우고 확인)
  const profile = useConsultProfile();
  const [surveyFor, setSurveyFor] = useState<SurveyFor | null>(null);
  const [recheckDone, setRecheckDone] = useState(false);
  const askRecheck = ready && profile.loaded && profile.complete && profile.needsRecheck && !recheckDone;
  // 서버에 저장한 입력창 값을 받기 전에는 묻지 않는다(빈 입력창이 떠 저장분을 덮어쓰지 않게)
  const canType = ready && profile.loaded && surveyFor === null;

  const ask = (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const parsed = parseQuestion(q);
    const answers = { ...profile.answers, ...parsed };
    const changed = changedKeys(parsed, profile.answers);
    const recheck = profile.needsRecheck && !recheckDone;
    if (!isComplete(answers) || recheck || changed.length > 0) {
      setInput("");
      setSurveyFor({ kind: "ask", text: q, answers, changed, recheck });
      return;
    }
    void send(q, undefined, chatProfileOf(profile.answers));
  };

  // 입력 칸·고치기는 마지막 답에서만(지난 답의 값은 이미 바뀌었을 수 있음)
  const lastAnswer = messages.findLastIndex((m) => m.role === "assistant");

  useEffect(() => {
    // 움직임 줄이기 설정이면 부드러운 스크롤 없이 바로
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [messages, busy]);

  // values: 입력 칸·고치기로 보낸 값(서버가 AI로 읽지 않고 그대로 계산). text는 대화창에 남길 글
  const send = async (text: string, values?: LoanValues, chatProfile?: ChatProfile) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", text: q }]);
    markChatActivity();
    setBusy(true);
    setStage(null);
    setElapsed(0);
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), CLIENT_TIMEOUT_MS);
    try {
      const reply = await postChatStream(q, conversationId, setStage, abort.signal, values, chatProfile);
      setConversationId(reply.conversation_id);
      setRemaining(reply.remaining);
      setDailyLimit(reply.daily_limit);
      setChatRemaining(reply.remaining);
      setMessages((m) => [...m, { role: "assistant", reply }]);
      markReplyArrived();
    } catch (e) {
      const text = abort.signal.aborted
        ? "답이 너무 늦어 기다리기를 멈췄습니다. 잠시 뒤 다시 물어봐 주세요."
        : e instanceof ApiError || e instanceof Error
          ? e.message
          : "상담 응답을 받지 못했습니다.";
      if (e instanceof ApiError && e.status === 429) {
        setRemaining(0);
        setChatRemaining(0);
      }
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) void refreshMe();
      setMessages((m) => [...m, { role: "system", text }]);
    } finally {
      window.clearTimeout(timer);
      setBusy(false);
    }
  };

  // 재리 말풍선에서 보낸 질문: 로그인 확인이 끝나면 한 번 보낸다
  const handled = useRef<number | null>(null);
  useEffect(() => {
    if (!askRequest || !ready || !profile.loaded || handled.current === askRequest.id) return;
    // 보낸 표시는 실제로 보낼 때 한다. 효과가 다시 돌며 앞 타이머를 지워도(개발 모드 이중 실행 등) 질문이 사라지지 않게
    const t = window.setTimeout(() => {
      if (handled.current === askRequest.id) return;
      handled.current = askRequest.id;
      ask(askRequest.text); // 필요하면 입력창을 먼저 띄운다
    }, 0);
    return () => window.clearTimeout(t);
    // ask는 매 렌더 새로 만들어지지만 질문 하나에 한 번만 보내면 된다(id로 막음)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askRequest, ready, profile.loaded]);

  return (
    <section
      aria-label="부동산 상담"
      // 마우스 오른쪽 클릭으로 닫기(사용자 요청 2026-11-28). 입력 칸(붙여넣기)·고른 글(복사)에서는 브라우저 메뉴 그대로
      onContextMenu={(e) => {
        // 브라우저 메뉴가 쓸모 있는 곳(입력 칸·링크·고른 글), 저장 전 입력이 사라질 곳(입력창), 터치 길게 누르기는 그대로
        const t = e.target as HTMLElement;
        const touch = (e.nativeEvent as PointerEvent).pointerType === "touch";
        if (touch || t.closest("input, textarea, select, a, [contenteditable='true'], [data-keep-open]")) return;
        if (window.getSelection()?.toString()) return;
        e.preventDefault();
        onClose();
      }}
      className="flex h-[min(72dvh,42rem)] w-full flex-col overflow-hidden rounded-[18px] bg-[rgba(250,250,252,0.82)] shadow-[0_0_0_0.5px_rgba(0,0,0,0.08),0_24px_64px_rgba(0,0,0,0.2)] backdrop-blur-[32px] backdrop-saturate-[180%] sm:h-[calc(100dvh-var(--hm-top,5.25rem)-1.25rem)] sm:w-[27.5rem]"
    >
      <header className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
        <div>
          <h2 className="text-[20px] font-bold tracking-[-0.02em]">부동산 상담</h2>
          <p className="text-[12px] text-[#6e6e73]">
            {/* 남은 질문 수는 서버가 첫 답과 함께 알려 준다. 그전에는 "– / –" 대신 감춘다(QA 2026-11-28) */}
            테스트 중
            {remaining !== null && dailyLimit !== null && ` · 남은 질문 ${remaining} / ${dailyLimit}`}
            {remaining !== null && remaining < (dailyLimit ?? 0) && ` · ${formatHm(nextQuotaReset())}에 다시 채워짐`}
          </p>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => onDock(side === "right" ? "left" : "right")}
            aria-label={side === "right" ? "왼쪽에 붙이기" : "오른쪽에 붙이기"}
            title={side === "right" ? "왼쪽에 붙이기" : "오른쪽에 붙이기"}
            className="grid size-9 place-items-center rounded-[10px] bg-[rgba(118,118,128,0.12)] text-[#3a3a3c] hover:text-[#1d1d1f]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <path d={side === "right" ? "M9 4v16" : "M15 4v16"} />
            </svg>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="상담 닫기"
            className="grid size-9 place-items-center rounded-[10px] bg-[rgba(118,118,128,0.12)] text-[#3a3a3c] hover:text-[#1d1d1f]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
              <path d="M5 12h14" />
            </svg>
          </button>
        </div>
      </header>

      {surveyFor !== null ? (
        <ConsultSurvey
          initial={{ answers: surveyFor.kind === "ask" ? surveyFor.answers : profile.answers, consent: profile.consent }}
          autoFilled={surveyFor.kind === "ask" ? surveyFor.changed : []}
          recheck={surveyFor.recheck}
          amountsSavingAvailable={profile.amountsSavingAvailable}
          submitLabel={surveyFor.kind === "ask" ? "이 정보로 답 받기" : "저장"}
          onSubmit={async (a, c) => {
            const msg = await submitSurvey(a, c); // 입력창 값이 최종(이 브라우저에 남기고, 동의한 만큼 서버에)
            const pending = surveyFor;
            setSurveyFor(null);
            setRecheckDone(true);
            if (msg) setMessages((m) => [...m, { role: "system", text: msg }]);
            if (pending.kind === "ask") void send(pending.text, undefined, chatProfileOf(a));
            return null;
          }}
        />
      ) : (
      <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-2" aria-live="polite">
        {askRecheck && (
          <JaeriBubble>
            <b className="text-[#1d1d1f]">정보를 입력한 지 90일이 지났어요.</b>
            <span>업데이트할 정보가 있나요?</span>
            <span className="text-[12px] text-[#6e6e73]">*자산, 소득, 신혼·출산 여부 등</span>
            <span className="mt-1 grid grid-cols-2 gap-1.5">
              <SurveyButton onClick={() => setSurveyFor({ kind: "edit", recheck: true })}>업데이트할게요</SurveyButton>
              <SurveyButton
                ghost
                onClick={() => {
                  setRecheckDone(true);
                  void confirmUnchanged(); // 확인한 때만 새로(같은 값)
                }}
              >
                그대로 할게요
              </SurveyButton>
            </span>
          </JaeriBubble>
        )}
        {me !== null && !ready && (
          <div className="flex flex-col gap-2.5 rounded-[14px] bg-white px-4 py-4 text-[14px] text-[#1d1d1f]">
            <JaeriImg pose="wave" alt={POSE_ALT.wave} className="h-[84px] w-auto self-center" />
            <p className="font-semibold">{me.logged_in ? "첫 로그인 동의를 마쳐 주세요" : "상담은 로그인한 뒤 이용할 수 있습니다"}</p>
            <p className="flex flex-col text-[13px] text-[#6e6e73]">
              {(me.logged_in
                ? ["화면 아래 동의 카드를 확인해 주세요.", "만 14세 이상 확인과 처리방침 동의를 마치면 바로 쓸 수 있습니다."]
                : ["지도·시세는 로그인 없이 볼 수 있습니다.", "상담 질문은 3시간마다 다시 채워집니다."]
              ).map((line) => (
                <span key={line}>{line}</span>
              ))}
            </p>
            {!me.logged_in && (
              <>
                <LoginLink provider="google" className="flex h-10 items-center justify-center gap-2 rounded-lg bg-white text-[14px] font-medium ring-1 ring-black/15 hover:bg-[#f5f5f7]">
                  <ProviderLogo provider="google" />
                  Google로 계속하기
                </LoginLink>
                <LoginLink provider="kakao" className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#fee500] text-[14px] font-medium text-black/85 hover:brightness-95">
                  <ProviderLogo provider="kakao" />
                  카카오로 계속하기
                </LoginLink>
              </>
            )}
          </div>
        )}
        {ready && !askRecheck && messages.length === 0 && (
          <div className="flex flex-col gap-2 pt-2 text-[14px] text-[#3a3a3c]">
            <div className="flex items-end gap-2">
              <JaeriImg pose="sit" alt={POSE_ALT.sit} className="h-[72px] w-auto" />
              <p className="flex flex-col pb-1">
                <b className="text-[#1d1d1f]">안녕하세요, 재리예요.</b>
                <span>대출 한도나 전월세 규정을 물어보세요.</span>
                {!profile.complete && <span className="text-[12px] text-[#6e6e73]">질문하면 내 정보를 한 번 물어볼게요.</span>}
                <button
                  type="button"
                  onClick={() => setSurveyFor({ kind: "edit", recheck: false })}
                  className="self-start text-[12px] font-semibold text-[#0066cc] hover:underline"
                >
                  {profile.complete ? "내 정보 고치기" : "내 정보 먼저 적기"}
                </button>
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => ask(s)}
                  className="rounded-full bg-[rgba(118,118,128,0.12)] px-3 py-1.5 text-left text-[13px] text-[#1d1d1f] hover:bg-[rgba(118,118,128,0.2)]"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <p key={i} className="hm-sheet-enter max-w-[85%] self-end whitespace-pre-wrap rounded-[18px_18px_6px_18px] bg-[#0071e3] px-3.5 py-2.5 text-[15px] leading-relaxed text-white">
              {m.text}
            </p>
          ) : m.role === "system" ? (
            <p key={i} role="alert" className="hm-sheet-enter self-center rounded-full bg-[rgba(118,118,128,0.12)] px-3 py-1.5 text-[12px] text-[#3a3a3c]">
              {m.text}
            </p>
          ) : (
            <Answer
              key={i}
              reply={m.reply}
              latest={i === lastAnswer}
              busy={busy}
              onSend={(text, values) => {
                // 고치기·빠진 값 입력 칸: 입력창 값에 먼저 반영하고(값의 주인은 입력창) 그 입력창 값과 함께 보낸다.
                // 입력창을 빼고 보내면 서버가 내 정보(집 보유 등)을 몰라 무주택처럼 계산한다(코드 검토 2026-11-27)
                const next = answersWithValues(profile.answers, values);
                editAnswers(next);
                void send(text, values, chatProfileOf(next));
              }}
            />
          ),
        )}
        {busy && (
          <div className="hm-sheet-enter flex items-end gap-1.5 self-start">
          <JaeriImg key={poseForStage(stage)} pose={poseForStage(stage)} alt={POSE_ALT[poseForStage(stage)]} className="hm-jaeri h-[52px] w-auto" />
          <p className="flex items-center gap-2 rounded-[18px_18px_18px_6px] bg-white px-3.5 py-2.5 text-[14px] text-[#6e6e73]" role="status">
            <span className="inline-flex gap-1" aria-hidden="true">
              <span className="size-1.5 motion-safe:animate-bounce rounded-full bg-[#8e8e93] [animation-delay:-0.2s]" />
              <span className="size-1.5 motion-safe:animate-bounce rounded-full bg-[#8e8e93] [animation-delay:-0.1s]" />
              <span className="size-1.5 motion-safe:animate-bounce rounded-full bg-[#8e8e93]" />
            </span>
            <span>
              {stage ? STAGE_LABEL[stage] : "질문을 보내는 중"}… <span className="tabular-nums text-[#8e8e93]">{elapsed}초</span>
            </span>
          </p>
          </div>
        )}
      </div>
      )}

      {/* 설문이 열려 있으면 질문 칸을 숨긴다(설문 아래 "상담 시작"과 겹쳐 보여서) */}
      <form
        hidden={surveyFor !== null}
        className="border-t border-[rgba(60,60,67,0.18)] px-3 pb-3 pt-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <label className="flex min-h-11 items-center gap-2 rounded-[22px] bg-white py-1 pl-3.5 pr-1 shadow-[0_0_0_0.5px_rgba(0,0,0,0.1)]">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={500}
            placeholder={
              ready ? "대출, 전세, 임대차법 등을 물어보세요" : "로그인하면 물어볼 수 있습니다"
            }
            disabled={!canType}
            aria-label="질문 입력"
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
          />
          <button
            type="submit"
            disabled={!canType || busy || !input.trim() || remaining === 0}
            aria-label="보내기"
            className="grid size-9 flex-none place-items-center rounded-full bg-[#0071e3] text-white disabled:bg-[#c7c7cc]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 19V5" />
              <path d="M6 11l6-6 6 6" />
            </svg>
          </button>
        </label>
        {/* 문장마다 한 줄(휴대폰 폭에서 "지워/집니다"로 끊기던 것, 2026-11-28) */}
        <p className="mt-1.5 flex items-start gap-1 px-1 text-[12px] font-semibold text-[#0066cc]">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-[3px] shrink-0">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <span className="flex flex-col">
            <span>자산·소득은 동의할 때만 암호화해 저장해요.</span>
            <span>대화는 1시간 뒤 지워져요.</span>
          </span>
        </p>
      </form>
    </section>
  );
}

function Answer({
  reply,
  latest,
  busy,
  onSend,
}: {
  reply: ChatReply;
  latest: boolean;
  busy: boolean;
  onSend: (text: string, values: LoanValues) => void;
}) {
  const calcs = reply.calcs?.length ? reply.calcs : reply.calc ? [reply.calc] : [];
  const pose = poseForReply(reply.kind);
  return (
    <div className="hm-sheet-enter flex items-end gap-1.5 self-start">
    <JaeriImg pose={pose} alt={POSE_ALT[pose]} className="mb-1 h-[48px] w-auto flex-none" />
    <div className="flex max-w-[86%] flex-col gap-2.5 rounded-[18px_18px_18px_6px] bg-white px-3.5 py-3 text-[15px] leading-relaxed">
      <p className="whitespace-pre-wrap">
        {parseAnswer(reply.answer).map((p, i) =>
          p.kind === "bold" ? (
            <strong key={i} className="font-semibold">
              {p.text}
            </strong>
          ) : p.kind === "cite" ? (
            <sup
              key={i}
              className="ml-0.5 text-[11px] font-semibold text-[#0071e3]"
              title={p.ns.map((n) => reply.sources[n - 1]?.title).filter(Boolean).join(", ")}
            >
              {p.ns.join(",")}
            </sup>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </p>
      {calcs.map((c, i) => {
        // 입력창을 보낸 답이면 은행 + 정책대출 비교(예산 패널과 같은 부품), 은행 줄을 펴면 은행 계산 자세히
        const o = reply.loan_options?.[i];
        return o ? (
          <LoanCompare
            key={c.region ?? i}
            options={o}
            title={c.region ? `${c.region} · 대출별 최대 집값` : undefined}
            bankDetail={<CalcCard c={c} />}
          />
        ) : (
          <CalcCard key={c.region ?? i} c={c} />
        );
      })}
      {reply.kind === "ask" && latest && reply.missing?.length ? (
        <LoanValuesBox.Missing missing={reply.missing} understood={reply.understood ?? []} busy={busy} onSend={onSend} />
      ) : null}
      {(calcs.length > 0 || reply.kind === "ask") && (
        <LoanValuesBox.Understood understood={reply.understood ?? []} editable={latest && calcs.length > 0} busy={busy} onSend={onSend} />
      )}
      {reply.notices.map((n) => (
        <p key={n} className="text-[12px] text-[#8a4b00]">
          {n}
        </p>
      ))}
      {reply.sources.length > 0 && (
        <details className="text-[13px] text-[#3a3a3c]">
          <summary className="cursor-pointer font-semibold text-[#0071e3]">근거 · {reply.sources.length}건</summary>
          <ol className="mt-1 list-decimal pl-5">
            {reply.sources.map((s) => (
              <li key={s.doc_path}>{s.title}</li>
            ))}
          </ol>
        </details>
      )}
      {(calcs.length > 0 || reply.kind === "answer") && (
        <p className="flex items-start gap-1.5 text-[12px] text-[#6e6e73]">
          <CautionIcon />
          <span className="flex flex-col">
            {calcs.length > 0 && <span>숫자는 계산기가 만들었습니다.</span>}
            {calcs.length > 0 && <span>실제 대출은 금융기관 심사로 정해집니다.</span>}
            <span>재리의 답변은 참고용으로만 활용해 주세요.</span>
          </span>
        </p>
      )}
      {/* 👍/👎: 서버가 번호를 붙인 답만(잡담 안내 등 번호 없는 답은 제외) */}
      {reply.turn ? <ChatRating conversationId={reply.conversation_id} turn={reply.turn} /> : null}
    </div>
    </div>
  );
}

/** 노란 주의 삼각형(답변 아래 안내 앞) */
function CautionIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" className="mt-px flex-none">
      <path d="M12 2.5 1.5 21h21L12 2.5z" fill="#ffcc00" stroke="#1d1d1f" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M12 9v6" stroke="#1d1d1f" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="12" cy="18" r="1.3" fill="#1d1d1f" />
    </svg>
  );
}

function CalcCard({ c }: { c: ChatCalc }) {
  if (c.max_price == null || c.loan == null) return null;
  return (
    <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-1.5 rounded-[10px] bg-[#f2f2f7] px-3 py-2.5 text-[14px]">
      {c.region && (
        <>
          <dt className="text-[#3a3a3c]">지역</dt>
          <dd className="text-right font-semibold">{c.region}</dd>
        </>
      )}
      <dt className="text-[#3a3a3c]">살 수 있는 최대 집값</dt>
      <dd className="text-right font-semibold tabular-nums">{formatKrwExact(c.max_price)}원</dd>
      <dt className="text-[#3a3a3c]">최대 대출 금액</dt>
      <dd className="text-right tabular-nums">{formatKrwExact(c.loan)}원</dd>
      <dt className="text-[#3a3a3c]">걸린 한도</dt>
      <dd className="text-right">{BINDING[String(c.binding)] ?? c.binding}</dd>
      {c.rate != null && (
        <>
          <dt className="text-[#3a3a3c]">금리 · 기준일</dt>
          <dd className="text-right tabular-nums">
            {(c.rate * 100).toFixed(2)}% · {c.as_of}
          </dd>
        </>
      )}
    </dl>
  );
}

/** 재리가 먼저 말을 거는 말풍선(설문 안내·90일 재확인) */
function JaeriBubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="hm-sheet-enter flex items-end gap-1.5 self-start pt-2">
      <JaeriImg pose="sit" alt={POSE_ALT.sit} className="mb-1 h-[56px] w-auto flex-none" />
      <div className="flex max-w-[86%] flex-col gap-1 rounded-[18px_18px_18px_6px] bg-white px-3.5 py-3 text-[14px] text-[#3a3a3c]">
        {children}
      </div>
    </div>
  );
}

function SurveyButton({ onClick, ghost = false, children }: { onClick: () => void; ghost?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`mt-1.5 h-10 rounded-xl border-2 border-[#1d1d1f] px-3 text-[13.5px] font-extrabold shadow-[2px_2px_0_#2c2c2e] ${
        ghost ? "bg-white text-[#1d1d1f]" : "bg-[#0a84ff] text-white"
      }`}
    >
      {children}
    </button>
  );
}
