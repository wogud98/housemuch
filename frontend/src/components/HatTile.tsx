"use client";

import type { HatTier } from "@/lib/api";
import { HAT_NAMES, type HatKey, jaeriSprite } from "@/lib/jaeriLook";

/**
 * 모자 카드(옷장 칸·상자 결과 공통, specs/002 Q4): 등급마다 바탕
 * 길냥이급 흰 바탕 · 집냥이급 보라 · 묘신급 황금(반짝임, 움직임 줄이기면 멈춤) · 수박(첫 로그인 보상) 연두
 */
export const TIER_LABEL: Record<HatTier, string> = {
  stray: "길냥이급",
  house: "집냥이급",
  divine: "묘신급",
  special: "첫 로그인 선물",
};
export const TIER_BG: Record<HatTier, string> = {
  stray: "bg-white",
  house: "bg-[#e4d7ff]",
  divine: "hm-divine",
  special: "bg-[#d9f99d]",
};

export default function HatTile({
  hat,
  tier,
  owned = true,
  size = 56,
  className = "",
}: {
  hat: string;
  tier: HatTier;
  owned?: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`grid place-items-center border-[1.5px] border-[#1d1d1f] shadow-[2px_2px_0_#2c2c2e] ${TIER_BG[tier]} ${className}`}
      style={{ width: size + 12, height: size + 12 }}
    >
      {owned ? (
        // eslint-disable-next-line @next/next/no-img-element -- 정적 내보내기라 이미지 최적화 서버가 없다
        <img
          src={jaeriSprite(hat, "wave").src}
          alt={HAT_NAMES[hat as HatKey] ?? hat}
          style={{ maxWidth: size, maxHeight: size }}
          className="object-contain"
        />
      ) : (
        <span aria-label="아직 없는 모자" className="text-[22px] font-black text-[#1d1d1f]/40">
          ?
        </span>
      )}
    </span>
  );
}
