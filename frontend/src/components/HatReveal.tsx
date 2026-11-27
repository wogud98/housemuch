"use client";

import { createPortal } from "react-dom";

import HatTile, { TIER_LABEL } from "@/components/HatTile";
import type { HatTier } from "@/lib/api";
import { HAT_NAMES, type HatKey } from "@/lib/jaeriLook";

/** 폭죽 조각(수박 색): 원 둘레로 퍼진다. 위치는 순서로 정해(그릴 때마다 같게) */
const SPARKS = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2;
  const d = 110 + (i % 3) * 34;
  return { dx: Math.cos(a) * d, dy: Math.sin(a) * d, color: ["#ff4d5e", "#3fae4f", "#1d1d1f", "#c2ff2e"][i % 4], delay: (i % 3) * 0.12 };
});

type CardProps = {
  hat: string | null; // null = 꽝
  tier: HatTier | null;
  title: string;
  fireworks?: boolean;
  wearLabel?: string;
  onWear: () => void;
  onClose: () => void;
};

/**
 * 상자에서 나온 모자(또는 꽝) 카드: 등급 바탕, 이름, [착용하기]. 보물상자 연출(ChestOpening)·첫 로그인 선물이 같이 쓴다.
 * fireworks: 첫 로그인 수박 선물일 때 수박 색 폭죽(사용자 결정 2026-11-27, 움직임 줄이기면 멈춤).
 */
export function HatCard({ hat, tier, title, fireworks = false, wearLabel = "착용하기", onWear, onClose }: CardProps) {
  return (
    <div className="hm-pop-in relative flex w-[17rem] flex-col items-center gap-3 border-2 border-[#1d1d1f] bg-white px-5 py-5 shadow-[5px_5px_0_#2c2c2e]">
      {fireworks &&
        SPARKS.map((s, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="hm-firework pointer-events-none absolute left-1/2 top-1/3 size-2.5"
            style={{ background: s.color, animationDelay: `${s.delay}s`, ["--dx" as string]: `${s.dx}px`, ["--dy" as string]: `${s.dy}px` }}
          />
        ))}
      <p className="text-[15px] font-extrabold">{title}</p>
      {hat && tier ? (
        <>
          <HatTile hat={hat} tier={tier} size={96} />
          <p className="flex flex-col items-center">
            <span className="text-[16px] font-bold">{HAT_NAMES[hat as HatKey] ?? hat}</span>
            <span className="text-[12px] text-[#6e6e73]">{TIER_LABEL[tier]}</span>
          </p>
          <span className="grid w-full grid-cols-2 gap-2">
            <button type="button" onClick={onClose} className="hm-retro-btn justify-center">
              닫기
            </button>
            <button type="button" onClick={onWear} className="hm-retro-btn justify-center !bg-[#c2ff2e]">
              {wearLabel}
            </button>
          </span>
        </>
      ) : (
        <>
          <p className="flex flex-col items-center text-[14px] text-[#3a3a3c]">
            <span>꽝이에요.</span>
            <span>다음 상자를 노려봐요.</span>
          </p>
          <button type="button" onClick={onClose} className="hm-retro-btn w-full justify-center">
            닫기
          </button>
        </>
      )}
    </div>
  );
}

/** 카드만 가운데 띄우기(연출 없이) */
export default function HatReveal(props: CardProps) {
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={props.title} className="fixed inset-0 z-[60] grid place-items-center bg-black/35 p-4" onClick={props.onClose}>
      <div onClick={(e) => e.stopPropagation()}>
        <HatCard {...props} />
      </div>
    </div>,
    document.body,
  );
}
