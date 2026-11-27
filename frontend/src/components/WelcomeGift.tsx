"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

import HatReveal from "@/components/HatReveal";
import PixelChest from "@/components/PixelChest";
import { WELCOME_HAT_TITLE } from "@/lib/wardrobeText";
import { claimWelcome, equipHat, useWardrobe } from "@/lib/wardrobe";

/**
 * 첫 로그인 선물(specs/002 Q7): 아직 받지 않은 계정에 수박 상자가 가운데 뜨고, 열면 수박 색 폭죽과 [지금 착용하기].
 * [나중에]면 이번 접속 동안만 숨긴다(다음에 다시 뜸).
 */
export default function WelcomeGift() {
  const w = useWardrobe();
  const [later, setLater] = useState(false);
  const [opening, setOpening] = useState(false);
  const [got, setGot] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (got) {
    return (
      <HatReveal
        hat="melon"
        tier="special"
        title={WELCOME_HAT_TITLE}
        fireworks
        wearLabel="지금 착용하기"
        onWear={() => {
          void equipHat("melon");
          setGot(false);
        }}
        onClose={() => setGot(false)}
      />
    );
  }
  if (!w?.welcome_pending || later) return null;

  const open = async () => {
    setOpening(true);
    const [r] = await Promise.all([claimWelcome(), new Promise((res) => window.setTimeout(res, 1000))]);
    setOpening(false);
    if (typeof r === "string") setError(r);
    else setGot(true);
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="첫 로그인 선물" className="fixed inset-0 z-[60] grid place-items-center bg-black/35 p-4">
      <div className="hm-pop-in flex w-[17rem] flex-col items-center gap-3 border-2 border-[#1d1d1f] bg-[#f3ffe0] px-5 py-5 shadow-[5px_5px_0_#2c2c2e]">
        <p className="flex flex-col items-center text-center">
          <span className="text-[15px] font-extrabold">첫 로그인 선물이 도착했어요!</span>
          <span className="text-[12px] text-[#3a3a3c]">재리에게 씌워 줄 모자가 들어 있어요.</span>
        </p>
        <span className={opening ? "hm-chest-shake" : "hm-chest-bob"}>
          <PixelChest size={84} open={opening} palette="melon" />
        </span>
        {error && (
          <p role="alert" className="text-[12px] text-[#c4251b]">
            {error}
          </p>
        )}
        <span className="grid w-full grid-cols-2 gap-2">
          <button type="button" onClick={() => setLater(true)} className="hm-retro-btn justify-center">
            나중에
          </button>
          <button type="button" disabled={opening} onClick={() => void open()} className="hm-retro-btn justify-center !bg-[#c2ff2e]">
            열어 보기
          </button>
        </span>
      </div>
    </div>,
    document.body,
  );
}
