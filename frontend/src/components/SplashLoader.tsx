"use client";

import { useEffect, useRef, useState } from "react";

import PixelMapMark from "@/components/PixelMapMark";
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
 * 바다는 지도 바다색, 지도 조각은 기본 색 체계(그라파이트), 핀·강조 지역은 선택 테두리 파랑.
 * 2026-11-26: 로고 테마(픽셀 글꼴·진한 테두리·블록 그림자)로 워드마크·글·진행 막대·마크를 통일(globals.css 끝).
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
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <filter id="hm-ld-caustic" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.011 0.016" numOctaves={2} seed={4} result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 0 0 0 0" />
            <feComponentTransfer>
              <feFuncA type="table" tableValues="0 0 0 0 0 0 0 0 .55 1 .55 0 0 0 0 0 0 0 0 0" />
            </feComponentTransfer>
            <feGaussianBlur stdDeviation="0.7" />
          </filter>
          <filter id="hm-ld-caustic2" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.018 0.012" numOctaves={2} seed={11} result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 0 0 0 0" />
            <feComponentTransfer>
              <feFuncA type="table" tableValues="0 0 0 0 0 0 0 0 0 .55 1 .55 0 0 0 0 0 0 0 0" />
            </feComponentTransfer>
            <feGaussianBlur stdDeviation="0.7" />
          </filter>
        </defs>
      </svg>
      {/* 물결 빛무늬(지도 바다와 같은 느낌). 필터 결과를 한 번 그린 뒤 움직임만 합성하도록 will-change */}
      <div className="hm-loader-caustic" aria-hidden="true" />
      <div className="hm-loader-caustic hm-loader-caustic-b" aria-hidden="true" />
      <div className="hm-loader-vignette" aria-hidden="true" />

      <div className="relative flex flex-col items-center gap-5 p-6">
        {/* 마크: 픽셀 지도에서 커서가 지역을 누르고, 파란 테두리가 로딩 진행률만큼 차오른다(진행 막대 대신, 2026-11-26) */}
        <div className="hm-loader-mark">
          <PixelMapMark className="h-auto w-full overflow-visible" progress={shown} />
        </div>

        {/* 워드마크: 상단 로고와 같은 픽셀 글꼴·입체 그림자, s는 로고와 같은 밝은 파랑(2026-11-26) */}
        <div className="hm-loader-brand">
          HOW<span className="text-[#4da3ff]">s</span>
          <span className="ml-[0.3em]">MUCH</span>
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
