"use client";

import { useEffect, useRef, useState } from "react";

import { hasSeenSplash, markSplashSeen } from "@/lib/viewSession";

export type LoadStage = "map" | "data" | "draw" | "done";

const STAGE: Record<Exclude<LoadStage, "done">, { text: string; progress: number }> = {
  map: { text: "지도를 준비하는 중", progress: 22 },
  data: { text: "실거래가를 불러오는 중", progress: 58 },
  draw: { text: "지역 경계를 그리는 중", progress: 86 },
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

  if (gone) return null;
  const s = stage === "done" ? { text: "거의 다 됐어요", progress: 100 } : STAGE[stage];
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
        <div className="hm-loader-tile">
          <svg viewBox="200 372 850 540" aria-hidden="true" className="h-auto w-[90%] overflow-visible">
            <defs>
              <linearGradient id="hm-ld-hot" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#5aaeff" />
                <stop offset="1" stopColor="#0a63d8" />
              </linearGradient>
              <linearGradient id="hm-ld-pin" x1="0.1" y1="0" x2="0.9" y2="1">
                <stop offset="0" stopColor="#6db4ff" />
                <stop offset=".55" stopColor="#0a84ff" />
                <stop offset="1" stopColor="#0a5bc4" />
              </linearGradient>
            </defs>
            {/* 지도 조각: 시세 구간처럼 그라파이트 색이 물결친다 */}
            <polygon className="hm-ld-land hm-ld-l1" points="308,632 388,577 432,568 545,592 570,628 472,676" />
            <polygon className="hm-ld-land hm-ld-l2" points="208,722 288,652 468,694 482,736 386,820 228,752" />
            <polygon className="hm-ld-land hm-ld-l3" points="682,632 712,592 812,568 868,582 946,634 858,704 830,708 780,672" />
            <polygon className="hm-ld-land hm-ld-l4" points="878,710 966,654 1038,696 1046,726 1030,752 976,776" />
            <polygon className="hm-ld-land hm-ld-l5" points="405,822 492,758 660,798 716,888 708,899 566,899 405,832" />
            <polygon className="hm-ld-land hm-ld-l6" points="698,796 830,728 952,786 800,868 742,894" />
            <polygon className="hm-ld-hot" points="488,692 580,650 610,682 668,648 780,682 806,714 682,782 506,744" />
            <ellipse className="hm-ld-shadow" cx="628" cy="728" rx="70" ry="16" />
            <ellipse className="hm-ld-ripple" cx="628" cy="728" rx="150" ry="44" />
            <ellipse className="hm-ld-ripple hm-ld-ripple-2" cx="628" cy="728" rx="150" ry="44" />
            <g className="hm-ld-pin-wrap">
              <g className="hm-ld-pin">
                <path
                  d="M628,386 C566,386 516,434 516,492 C516,526 534,554 560,590 L608,656 Q628,688 648,656 L698,590 C722,556 740,526 740,492 C740,434 690,386 628,386 Z"
                  fill="url(#hm-ld-pin)"
                  stroke="#fff"
                  strokeWidth="12"
                  strokeLinejoin="round"
                />
                <circle cx="628" cy="490" r="43" fill="#fff" />
              </g>
            </g>
          </svg>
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
        <div className="hm-loader-bar" aria-hidden="true">
          <i style={{ width: `${s.progress}%` }} />
        </div>
      </div>
    </div>
  );
}
