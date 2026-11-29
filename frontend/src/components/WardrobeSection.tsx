"use client";

import { useState } from "react";

import HatTile, { TIER_LABEL } from "@/components/HatTile";
import OddsLine from "@/components/OddsLine";
import Presence from "@/components/Presence";
import { HAT_NAMES, type HatKey } from "@/lib/jaeriLook";
import { equipHat, useWardrobe } from "@/lib/wardrobe";

/**
 * 마이페이지 "재리 옷장"(specs/002 US-3): 모자를 도감처럼 보고 누르면 쓴다(다시 누르면 벗음).
 * 없는 모자는 ?와 등급만. 아래에 오늘 남은 상자와 지금 확률.
 */
export default function WardrobeSection() {
  const w = useWardrobe();
  const [error, setError] = useState<string | null>(null);
  if (!w) return null;
  const owned = w.hats.filter((h) => h.owned).length;
  const wear = async (key: string | null) => setError(await equipHat(key));
  return (
    <section className="flex flex-col gap-2.5 rounded-[14px] bg-white px-4 py-3 shadow-[0_0_0_0.5px_rgba(0,0,0,0.06)]">
      <span className="flex items-center justify-between">
        <span className="text-[17px] font-semibold">재리 옷장</span>
        <span className="text-[12px] tabular-nums text-[#6e6e73]">
          {owned} / {w.hats.length}
        </span>
      </span>
      <ul className="grid grid-cols-4 gap-2">
        {w.hats.map((h) => {
          const on = w.equipped === h.key;
          return (
            <li key={h.key} className="flex flex-col items-center gap-1">
              <button
                type="button"
                disabled={!h.owned}
                aria-pressed={on}
                onClick={() => void wear(on ? null : h.key)}
                title={h.owned ? (on ? "누르면 벗어요" : "누르면 써요") : `${TIER_LABEL[h.tier]} · 보물상자에서 나와요`}
                className={`rounded-[2px] ${on ? "outline outline-[3px] outline-offset-2 outline-[#c2ff2e]" : ""}`}
              >
                <HatTile hat={h.key} tier={h.tier} owned={h.owned} size={44} />
              </button>
              <span className="max-w-full truncate text-[11px] font-semibold text-[#3a3a3c]">
                {h.owned ? HAT_NAMES[h.key as HatKey] : TIER_LABEL[h.tier]}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="flex flex-col text-[12px] text-[#6e6e73]">
        {Object.keys(w.odds).length > 0 ? (
          <>
            <span>지도를 단지 단계로 둘러보면 가끔 보물상자가 나와요.</span>
            <span className="tabular-nums">
              오늘 {w.opens_left}번 더 · <OddsLine odds={w.odds} />
            </span>
          </>
        ) : (
          <span>모자를 다 모았어요.</span>
        )}
      </p>
      <Presence value={error} render={(m, cls) => <p role="alert" className={`${cls} text-[12px] text-[#c4251b]`}>{m}</p>} />
    </section>
  );
}
