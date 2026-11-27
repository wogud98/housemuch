"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";

import ChestOpening, { type ChestOutcome } from "@/components/ChestOpening";
import PixelChest from "@/components/PixelChest";
import { claimWelcome, equipHat, useWardrobe } from "@/lib/wardrobe";
import { WELCOME_HAT_TITLE } from "@/lib/wardrobeText";

/**
 * 첫 로그인 선물(specs/002 Q7): 아직 받지 않은 계정에 수박 상자가 가운데 뜨고, 열면 보물상자와 같은 연출(수박 색 빛·픽셀)로
 * 이어져 [지금 착용하기]. [나중에]면 이번 접속 동안만 숨긴다(다음에 다시 뜸).
 */
export default function WelcomeGift() {
  const w = useWardrobe();
  const chestRef = useRef<HTMLSpanElement>(null);
  const [later, setLater] = useState(false);
  const [opening, setOpening] = useState<{ x: number; y: number } | null>(null);
  const [outcome, setOutcome] = useState<ChestOutcome | null>(null);

  const close = () => {
    setOpening(null);
    setOutcome(null);
  };

  if (opening) {
    return (
      <ChestOpening
        from={opening}
        result={outcome}
        palette="melon"
        startScale={84 / 46}
        title={WELCOME_HAT_TITLE}
        wearLabel="지금 착용하기"
        onWear={(hat) => {
          void equipHat(hat);
          close();
        }}
        onClose={close}
      />
    );
  }
  if (!w?.welcome_pending || later) return null;

  const open = async () => {
    const r = chestRef.current?.getBoundingClientRect();
    setOpening(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 });
    const got = await claimWelcome();
    setOutcome(typeof got === "string" ? { error: got } : { hat: "melon", tier: "special" });
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="첫 로그인 선물" className="fixed inset-0 z-[60] grid place-items-center bg-black/35 p-4">
      <div className="hm-pop-in flex w-[17rem] flex-col items-center gap-3 border-2 border-[#1d1d1f] bg-[#f3ffe0] px-5 py-5 shadow-[5px_5px_0_#2c2c2e]">
        <p className="flex flex-col items-center text-center">
          <span className="text-[15px] font-extrabold">첫 로그인 선물이 도착했어요!</span>
          <span className="text-[12px] text-[#3a3a3c]">재리에게 씌워 줄 모자가 들어 있어요.</span>
        </p>
        <span ref={chestRef} className="hm-chest-bob">
          <PixelChest size={84} palette="melon" />
        </span>
        <span className="grid w-full grid-cols-2 gap-2">
          <button type="button" onClick={() => setLater(true)} className="hm-retro-btn justify-center">
            나중에
          </button>
          <button type="button" onClick={() => void open()} className="hm-retro-btn justify-center !bg-[#c2ff2e]">
            열어 보기
          </button>
        </span>
      </div>
    </div>,
    document.body,
  );
}
