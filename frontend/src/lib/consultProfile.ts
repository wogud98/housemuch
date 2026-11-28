"use client";

/**
 * 상담 전 설문 "내 정보" 공용 저장소(한 곳, specs/003 6-1). 상담 창·마이페이지·예산 패널이 같은 값을 본다.
 *
 * - 이 브라우저: 설문 값과 저장 동의를 로그인해 있는 동안 남긴다(로그아웃이 확인되면 지움).
 * - 서버: "내 정보 저장"에 동의했을 때만 /me/consult-profile에 저장(자산·소득·민감정보는 각각 따로 동의).
 *   로그인하면 서버에 저장된 값으로 채운다(저장 안 한 항목은 이 브라우저 값 그대로).
 */
import { useEffect, useSyncExternalStore } from "react";

import { ApiError, deleteConsultProfile, fetchConsultProfile, putConsultProfile, type ConsultProfile } from "@/lib/api";
import {
  EMPTY_ANSWERS,
  fromProfile,
  isComplete,
  NO_CONSENT,
  type SurveyAnswers,
  type SurveyConsent,
  toBody,
} from "@/lib/consultSurvey";
import { onLoginResult } from "@/lib/loginPopup";
import { isReady, useMe, whenLoggedOut } from "@/lib/session";

// 이 브라우저 저장소의 이름(비밀값 아님)
const STORAGE_NAME = "hm.consult.v1";

export interface ConsultState {
  answers: SurveyAnswers;
  consent: SurveyConsent;
  loaded: boolean; // 서버 값을 한 번 받아 맞췄는가
  saved: boolean; // 서버에 저장돼 있는가
  needsRecheck: boolean; // 확인한 지 90일이 지남
  amountsSavingAvailable: boolean;
}

function readLocal(): Pick<ConsultState, "answers" | "consent"> {
  try {
    const raw = window.localStorage.getItem(STORAGE_NAME);
    if (!raw) return { answers: EMPTY_ANSWERS, consent: NO_CONSENT };
    const v = JSON.parse(raw) as Partial<Pick<ConsultState, "answers" | "consent">>;
    return { answers: { ...EMPTY_ANSWERS, ...v.answers }, consent: { ...NO_CONSENT, ...v.consent } };
  } catch {
    return { answers: EMPTY_ANSWERS, consent: NO_CONSENT };
  }
}

function writeLocal(s: Pick<ConsultState, "answers" | "consent">): void {
  try {
    window.localStorage.setItem(STORAGE_NAME, JSON.stringify({ answers: s.answers, consent: s.consent }));
  } catch {
    // 저장소를 쓸 수 없으면 이번 화면에서만
  }
}

const INITIAL: ConsultState = {
  answers: EMPTY_ANSWERS,
  consent: NO_CONSENT,
  loaded: false,
  saved: false,
  needsRecheck: false,
  amountsSavingAvailable: true,
};

let state: ConsultState = typeof window === "undefined" ? INITIAL : { ...INITIAL, ...readLocal() };
let loading: Promise<void> | null = null;
let generation = 0; // 계정이 바뀌면 올려 앞 계정 요청의 늦은 응답을 버린다
let edits = 0; // 값을 고칠 때마다 올린다: 저장 응답이 늦게 와도 그 뒤에 고친 값을 옛 값으로 되돌리지 않게
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(patch: Partial<ConsultState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

/** 서버 값 반영. keepAnswers: 이 요청 뒤에 화면에서 또 고쳤으면 값은 두고 상태(저장 여부 등)만.
 *  서버에 저장이 없으면 동의도 꺼진 것으로(30일 미접속 삭제·다른 기기에서 지움 뒤 다시 묻지 않고 저장하지 않게) */
function applyProfile(p: ConsultProfile, keepAnswers = false): void {
  const { answers, consent } = fromProfile(p, state.answers);
  set({
    answers: keepAnswers ? state.answers : answers,
    consent,
    saved: p.saved,
    needsRecheck: p.needs_recheck,
    amountsSavingAvailable: p.amounts_saving_available,
    loaded: true,
  });
  writeLocal(state);
}

function reset(): void {
  generation += 1;
  loading = null;
  clearTimeout(saveTimer);
  try {
    window.localStorage.removeItem(STORAGE_NAME);
  } catch {
    // 무시
  }
  set({ ...INITIAL });
}
if (typeof window !== "undefined") {
  whenLoggedOut(reset);
  // 새로 로그인하면 앞 세션 값은 버린다: 로그아웃을 못 보고 다른 계정으로 들어온 경우에도 앞 계정 값이 남지 않게.
  // 동의하지 않은 값은 원래 "로그인 중에만"이라 같은 계정이어도 버리는 것이 맞고, 저장한 값은 서버에서 다시 받는다
  onLoginResult(reset);
}

function load(): void {
  if (loading) return;
  const gen = generation;
  loading = fetchConsultProfile()
    .then((p) => {
      if (gen === generation) applyProfile(p);
    })
    .catch(() => {
      if (gen === generation) set({ loaded: true }); // 못 받으면 이 브라우저 값으로
    })
    .finally(() => {
      if (gen === generation) loading = null;
    });
}

/**
 * 설문을 마치거나 고침: 값은 바로 이 브라우저에 남기고, 동의한 만큼 서버에 저장(동의를 끄면 서버에서 지움).
 * 동의(저장 여부)는 서버가 받아들인 뒤에만 바꾼다: 끄기가 실패했는데 끈 것처럼 보이거나, 켜기가 실패했는데 켠 것처럼 보이지 않게.
 * 실패하면 안내 문구
 */
export async function submitSurvey(answers: SurveyAnswers, consent: SurveyConsent): Promise<string | null> {
  const turningOff = state.consent.situation && !consent.situation;
  edits += 1;
  const mine = edits;
  set({ answers });
  writeLocal(state);
  const gen = generation;
  try {
    const p = await putConsultProfile(toBody(answers, consent));
    if (gen === generation) applyProfile(p, mine !== edits);
    return null;
  } catch (e) {
    if (turningOff) return "저장을 지우지 못했어요. 잠시 뒤 다시 해 주세요.";
    return e instanceof ApiError ? e.message : "저장하지 못했어요. 이번 로그인 동안만 쓸게요.";
  }
}

/** 서버에 저장한 내 정보 지우기(마이페이지). 이 브라우저 값은 로그인 중에만 그대로 둔다. 실패하면 안내 문구 */
export async function eraseSaved(): Promise<string | null> {
  const gen = generation;
  try {
    await deleteConsultProfile();
    if (gen === generation) {
      clearTimeout(saveTimer);
      set({ consent: NO_CONSENT, saved: false });
      writeLocal(state);
    }
    return null;
  } catch {
    return "저장을 지우지 못했어요. 잠시 뒤 다시 해 주세요.";
  }
}

/** 예산 패널(연동)·상담 고치기에서 고친 값: 바로 반영하고, 저장에 동의했으면 입력을 멈추고 1초 뒤 서버에 한 번 */
export function editAnswers(answers: SurveyAnswers): void {
  edits += 1;
  set({ answers });
  writeLocal(state);
  if (!state.consent.situation) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void submitSurvey(state.answers, state.consent), 1000);
}

/** 90일 재확인에서 "그대로": 같은 값으로 다시 저장해 확인한 때를 새로 한다 */
export const confirmUnchanged = () => submitSurvey(state.answers, state.consent);

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 설문 상태. 로그인·첫 동의를 마쳤으면 처음 쓸 때 서버 값을 받아 맞춘다 */
export function useConsultProfile(): ConsultState & { complete: boolean } {
  const me = useMe();
  const ready = isReady(me);
  const value = useSyncExternalStore(
    subscribe,
    () => state,
    () => INITIAL,
  );
  useEffect(() => {
    if (ready && !value.loaded) load();
  }, [ready, value.loaded]);
  return { ...value, complete: isComplete(value.answers) };
}
