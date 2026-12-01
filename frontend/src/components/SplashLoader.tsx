"use client";

import { useEffect, useRef, useState } from "react";

import { nextProgress } from "@/lib/loadProgress";
import { hasSeenSplash, markSplashSeen } from "@/lib/viewSession";

export type LoadStage = "map" | "data" | "draw" | "done";

const STAGE: Record<Exclude<LoadStage, "done">, { text: string; progress: number; creep: number }> = {
  // 초반에 빨리 차오르도록 앞 단계 목표를 높게, 뒤로 갈수록 천천히(lib/loadProgress의 속도와 함께)
  map: { text: "지도를 준비하는 중", progress: 38, creep: 58 },
  data: { text: "실거래가를 불러오는 중", progress: 66, creep: 84 },
  draw: { text: "지역 경계를 그리는 중", progress: 88, creep: 96 },
};
const MIN_SHOW_MS = 600; // 너무 빨리 끝나도 깜빡이지 않게
const FADE_MS = 600;

/**
 * 처음 열 때의 로딩 화면(사용자 시안 hows-much-loader.html을 사이트 디자인에 맞춤, 2026-11-24).
 * 2026-12-01: 픽셀 테마를 걷어 내고 상단 로고와 같은 깔끔한 글자·옅은 바다색 바탕·얇은 진행 막대로(사용자 피드백).
 * 진행 막대는 실제 단계(지도 준비 → 실거래가 받기 → 경계 그리기 → 첫 화면 완성)를 따른다.
 * 서버가 그린 HTML에 처음부터 들어 있어 스크립트가 뜨기 전부터 보인다.
 */
export default function SplashLoader({ stage }: { stage: LoadStage }) {
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const shownAt = useRef(0);
  // 이 탭에서 이미 봤으면 큰 화면 대신 위쪽 작은 표시(큰 화면은 layout의 스크립트+CSS가 처음부터 숨김)
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    shownAt.current = Date.now();
    const t = window.setTimeout(() => setCompact(hasSeenSplash()), 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (stage !== "done") return;
    markSplashSeen();
    const wait = Math.max(0, MIN_SHOW_MS - (Date.now() - shownAt.current));
    const t1 = window.setTimeout(() => setLeaving(true), wait);
    const t2 = window.setTimeout(() => setGone(true), wait + FADE_MS + 50);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [stage]);

  const s = stage === "done" ? { text: "거의 다 됐어요", progress: 100, creep: 100 } : STAGE[stage];
  // 보이는 진행률: 단계 사이에도 멈추지 않고 부드럽게 차오른다(lib/loadProgress)
  const [shown, setShown] = useState(0);
  const target = useRef(s);
  useEffect(() => {
    target.current = s;
  });
  useEffect(() => {
    if (gone) return; // 로딩 화면이 사라지면 멈춘다
    const t = window.setInterval(() => setShown((v) => nextProgress(v, target.current)), 100);
    return () => window.clearInterval(t);
  }, [gone]);
  if (gone) return null;
  if (compact)
    return (
      <p role="status" className={`hm-loader-mini hm-glass ${leaving ? "hm-loader-mini-done" : ""}`}>
        <span className="hm-loader-mini-spin" aria-hidden="true" />
        {s.text}…
      </p>
    );

  return (
    <div className={`hm-loader ${leaving ? "hm-loader-done" : ""}`} role="status" aria-live="polite" aria-busy={!leaving} aria-label="지도를 불러오는 중">
      <div className="relative flex flex-col items-center gap-5 p-6">
        {/* 워드마크: 상단 로고와 같은 굵은 글자, s만 파랑(사용자 피드백 2026-12-01: 게임 같은 픽셀 테마가 서비스와 안 어울림) */}
        <div className="hm-loader-brand">
          HOW<span className="text-[#0071e3]">s</span> MUCH
        </div>
        <p className="hm-loader-tag">우리 동네 집값과 대출, 지도 한 장에서</p>
        {/* 진행 막대: 실제 단계(지도 준비 → 실거래가 받기 → 경계 그리기)를 따른다 */}
        <div className="hm-loader-bar" aria-hidden="true">
          <i style={{ width: `${shown}%` }} />
        </div>
        <div className="hm-loader-msg">
          {s.text}
          <span className="hm-loader-dots" aria-hidden="true">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </div>
      </div>
    </div>
  );
}
