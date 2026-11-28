"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import HatCard from "@/components/HatCard";
import PixelChest from "@/components/PixelChest";
import type { HatTier } from "@/lib/api";

/**
 * 보물상자 여는 연출(사용자 요청 2026-11-28: 화면이 자연스럽게 이어지고 더 화려하게).
 * 1) 누른 상자가 그 자리에서 가운데로 날아오고 바탕이 어두워진다 → 2) 결과를 기다리며 흔들림 →
 * 3) 뚜껑이 열리며 등급 색 스포트라이트·회전 빛줄기·흩날리는 픽셀(길냥이 흰색·집냥이 보라·묘신 황금, 꽝 회색) →
 * 4) 빛 위로 결과 카드, 주변에 반짝이는 픽셀. 움직임 줄이기 설정이면 날아오기·흩날림 없이 빛만.
 * 무엇이 나올지는 부르는 쪽이 서버에서 받아 result로 넘긴다(null = 기다리는 중).
 */
export type ChestOutcome = { hat: string; tier: HatTier } | { miss: true } | { error: string };

const COLORS: Record<HatTier | "miss", { beam: string; glow: string; pixels: string[] }> = {
  stray: { beam: "rgba(255,255,255,0.55)", glow: "rgba(255,255,255,0.75)", pixels: ["#ffffff", "#f1f1f4", "#dcdce2", "#c2ff2e"] },
  house: { beam: "rgba(186,140,255,0.55)", glow: "rgba(167,112,255,0.75)", pixels: ["#c9a7ff", "#8b5cf6", "#ffffff", "#e4d7ff"] },
  divine: { beam: "rgba(255,214,90,0.6)", glow: "rgba(255,200,40,0.85)", pixels: ["#ffe27a", "#f5b700", "#fff3b8", "#ffffff"] },
  special: { beam: "rgba(255,120,135,0.5)", glow: "rgba(63,174,79,0.7)", pixels: ["#ff4d5e", "#3fae4f", "#1d1d1f", "#c2ff2e"] },
  miss: { beam: "rgba(170,176,184,0.35)", glow: "rgba(170,176,184,0.45)", pixels: ["#9aa0a6", "#c7c7cc", "#6e6e73"] },
};

// 흩날리는 픽셀: 순서로 방향·거리·크기를 정해(그릴 때마다 같게) 원 둘레로 퍼졌다 떨어진다
const BURST = Array.from({ length: 40 }, (_, i) => {
  const a = (i / 40) * Math.PI * 2 + (i % 2) * 0.12;
  const d = 120 + ((i * 37) % 110);
  return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 40, size: 5 + (i % 3) * 2, delay: (i % 5) * 0.05, spin: (i % 2 ? 1 : -1) * (90 + (i % 4) * 60) };
});
// 카드 주변에 남아 반짝이는 픽셀
const TWINKLE = Array.from({ length: 14 }, (_, i) => ({
  x: Math.cos((i / 14) * Math.PI * 2) * (150 + (i % 3) * 18),
  y: Math.sin((i / 14) * Math.PI * 2) * (170 + (i % 2) * 20),
  delay: (i % 7) * 0.3,
}));

type Phase = "fly" | "shake" | "burst" | "reveal";

export default function ChestOpening({
  from,
  result,
  palette = "wood",
  startScale = 1,
  title,
  wearLabel = "착용하기",
  onWear,
  onClose,
}: {
  from: { x: number; y: number }; // 누른 상자의 화면 가운데
  result: ChestOutcome | null;
  palette?: "wood" | "melon";
  startScale?: number; // 누른 상자가 46px보다 크게 그려져 있었으면 그 크기에서 시작(크기가 튀지 않게)
  title: string;
  wearLabel?: string;
  onWear: (hat: string) => void;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("fly");
  const [atCenter, setAtCenter] = useState(false);
  const [minShakeDone, setMinShakeDone] = useState(false);

  // 1) 다음 그림에서 가운데로(옮겨 가는 움직임은 CSS), 0.45초 뒤 흔들기
  useEffect(() => {
    const a = window.requestAnimationFrame(() => setAtCenter(true));
    const b = window.setTimeout(() => setPhase("shake"), 450);
    const c = window.setTimeout(() => setMinShakeDone(true), 450 + 700);
    return () => {
      window.cancelAnimationFrame(a);
      window.clearTimeout(b);
      window.clearTimeout(c);
    };
  }, []);
  // 2) 결과가 오고 최소한 흔든 뒤 열기. 열 수 없다는 답(오늘 다 엶·대기 중·연결 오류)이면 뚜껑을 열지 않고 바로 안내
  useEffect(() => {
    if (phase !== "shake" || !result || !minShakeDone) return;
    const a = window.setTimeout(() => setPhase("error" in result ? "reveal" : "burst"), 0);
    return () => window.clearTimeout(a);
  }, [phase, result, minShakeDone]);
  // Esc로 닫기: 날아오는 동안만 빼고 언제든(답이 늦어도 화면에 갇히지 않게, 코드 리뷰 2026-11-28).
  // 기다리는 중에 닫아도 서버가 준 모자는 옷장에 들어간다
  useEffect(() => {
    if (phase === "fly") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, onClose]);
  // 카드가 뜨면 키보드 초점을 주 단추로(착용하기, 꽝·안내면 닫기)
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (phase === "reveal") cardRef.current?.querySelector<HTMLButtonElement>("[data-primary]")?.focus();
  }, [phase]);
  // 3) 연 뒤 0.9초에 카드(열기와 따로: 한 효과에 두면 단계가 바뀌며 카드 예약까지 지워졌다)
  useEffect(() => {
    if (phase !== "burst") return;
    const b = window.setTimeout(() => setPhase("reveal"), 900);
    return () => window.clearTimeout(b);
  }, [phase]);

  const tier: HatTier | "miss" = result && "hat" in result ? result.tier : "miss";
  const c = COLORS[tier];
  const failed = !!result && "error" in result;
  const lit = (phase === "burst" || phase === "reveal") && !failed;
  const cx = typeof window === "undefined" ? 0 : window.innerWidth / 2;
  const cy = typeof window === "undefined" ? 0 : window.innerHeight / 2;
  const pos = atCenter ? { x: cx, y: cy - (phase === "reveal" ? 150 : 0) } : from;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[60] overflow-hidden transition-colors duration-500"
      style={{ background: atCenter ? "rgba(10,12,18,0.62)" : "rgba(10,12,18,0)" }}
      onClick={phase === "reveal" ? onClose : undefined}
    >
      {/* 위에서 내리꽂는 스포트라이트 */}
      <div
        aria-hidden="true"
        className="hm-spotlight pointer-events-none absolute left-1/2 top-0 h-full w-[70vmin] -translate-x-1/2 transition-opacity duration-500"
        style={{ opacity: lit ? 1 : 0, background: `linear-gradient(to bottom, ${c.beam}, transparent 85%)` }}
      />
      {/* 회전 빛줄기 + 둥근 빛 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 size-[640px] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-500"
        style={{ opacity: lit ? 1 : 0 }}
      >
        <div className="hm-beams absolute inset-0 rounded-full" style={{ background: `repeating-conic-gradient(from 0deg, ${c.beam} 0deg 7deg, transparent 7deg 26deg)` }} />
        <div className="hm-glow absolute inset-[22%] rounded-full" style={{ background: `radial-gradient(circle, ${c.glow} 0%, transparent 65%)` }} />
      </div>
      {/* 흩날리는 픽셀 */}
      {lit &&
        BURST.map((p, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="hm-pixel-burst pointer-events-none absolute left-1/2 top-1/2"
            style={{
              width: p.size,
              height: p.size,
              background: c.pixels[i % c.pixels.length],
              boxShadow: "1px 1px 0 rgba(0,0,0,0.35)",
              animationDelay: `${p.delay}s`,
              ["--dx" as string]: `${p.dx}px`,
              ["--dy" as string]: `${p.dy}px`,
              ["--spin" as string]: `${p.spin}deg`,
            }}
          />
        ))}
      {phase === "reveal" &&
        TWINKLE.map((t, i) => (
          <span
            key={`t${i}`}
            aria-hidden="true"
            className="hm-twinkle pointer-events-none absolute left-1/2 top-1/2 size-[6px]"
            style={{ background: c.pixels[i % c.pixels.length], translate: `${t.x}px ${t.y}px`, animationDelay: `${t.delay}s` }}
          />
        ))}
      {/* 상자: 누른 자리 → 가운데(열리면 위로 비켜 카드 자리를 비움) */}
      <div
        aria-hidden="true"
        className="absolute transition-[left,top,transform] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{ left: pos.x, top: pos.y, transform: `translate(-50%, -50%) scale(${atCenter ? (phase === "reveal" ? 1.1 : 2.2) : startScale})` }}
      >
        <span className={`block ${phase === "shake" ? "hm-chest-shake-loop" : ""}`}>
          <PixelChest size={46} open={lit} palette={palette} />
        </span>
      </div>
      {/* 결과를 화면 읽기 프로그램에 알림 */}
      <p className="sr-only" aria-live="polite">
        {phase === "reveal" && result ? ("error" in result ? result.error : "hat" in result ? "모자가 나왔어요" : "꽝이에요") : ""}
      </p>
      {/* 결과 카드 */}
      {phase === "reveal" && result && (
        <div ref={cardRef} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[30%]" onClick={(e) => e.stopPropagation()}>
          {"error" in result ? (
            <div className="hm-pop-in flex w-[17rem] flex-col items-center gap-3 border-2 border-[#1d1d1f] bg-white px-5 py-5 shadow-[5px_5px_0_#2c2c2e]">
              <p className="text-center text-[14px]">{result.error}</p>
              <button type="button" data-primary onClick={onClose} className="hm-retro-btn w-full justify-center">
                닫기
              </button>
            </div>
          ) : (
            <HatCard
              hat={"hat" in result ? result.hat : null}
              tier={"hat" in result ? result.tier : null}
              title={title}
              wearLabel={wearLabel}
              onWear={() => "hat" in result && onWear(result.hat)}
              onClose={onClose}
            />
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
