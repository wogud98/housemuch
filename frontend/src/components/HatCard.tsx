"use client";

import HatTile, { TIER_LABEL } from "@/components/HatTile";
import type { HatTier } from "@/lib/api";
import { HAT_NAMES, type HatKey } from "@/lib/jaeriLook";

type CardProps = {
  hat: string | null; // null = 꽝
  tier: HatTier | null;
  title: string;
  wearLabel?: string;
  onWear: () => void;
  onClose: () => void;
};

/** 상자에서 나온 모자(또는 꽝) 카드: 등급 바탕, 이름, [착용하기]. 보물상자 연출(ChestOpening)의 마지막 장면 */
export default function HatCard({ hat, tier, title, wearLabel = "착용하기", onWear, onClose }: CardProps) {
  return (
    <div className="hm-pop-in relative flex w-[17rem] flex-col items-center gap-3 border-2 border-[#1d1d1f] bg-white px-5 py-5 shadow-[5px_5px_0_#2c2c2e]">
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
            <button type="button" data-primary onClick={onWear} className="hm-retro-btn justify-center !bg-[#c2ff2e]">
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
          <button type="button" data-primary onClick={onClose} className="hm-retro-btn w-full justify-center">
            닫기
          </button>
        </>
      )}
    </div>
  );
}
