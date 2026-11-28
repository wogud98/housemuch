"use client";

import type { HatTier } from "@/lib/api";
import { useColorAssist } from "@/lib/colorAssist";
import { HAT_NAMES, type HatKey, jaeriSprite } from "@/lib/jaeriLook";

/**
 * 모자 카드(옷장 칸·상자 결과 공통, specs/002 Q4): 등급마다 바탕
 * 길냥이급 흰 바탕 · 집냥이급 보라 · 묘신급 황금(반짝임, 움직임 줄이기면 멈춤) · 수박(첫 로그인 보상) 연두.
 * 옷장에서 가진 모자는 이름만 보여 등급이 바탕색으로만 나뉜다 → 색 구분 돕기(lib/colorAssist)를 켜면
 * 오른쪽 아래에 등급 표시(별 수·선물)를 붙인다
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

/** 색 구분 돕기의 등급 표시: 별이 많을수록 귀한 등급, 첫 로그인 선물은 글자로 */
export const TIER_MARK: Record<HatTier, string> = {
  stray: "★",
  house: "★★",
  divine: "★★★",
  special: "선물",
};
/** 이보다 작은 칸(재리 옆 모자 고르기 22px)에는 등급 표시를 붙이지 않는다(그림이 가려짐) */
const MARK_MIN_SIZE = 40;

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
  const mark = useColorAssist() && size >= MARK_MIN_SIZE;
  return (
    <span
      className={`relative grid place-items-center border-[1.5px] border-[#1d1d1f] shadow-[2px_2px_0_#2c2c2e] ${TIER_BG[tier]} ${className}`}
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
      {mark && (
        <span
          aria-hidden="true"
          className="absolute bottom-0 right-0 z-10 border-l-[1.5px] border-t-[1.5px] border-[#1d1d1f] bg-white px-[3px] py-px text-[9px] font-black leading-none text-[#1d1d1f]"
        >
          {TIER_MARK[tier]}
        </span>
      )}
    </span>
  );
}
