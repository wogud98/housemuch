"use client";

import { useEffect, useState } from "react";

import SlidePresence from "@/components/SlidePresence";

const KEY = "hm.budgetHintSeen";

/**
 * '살 수 있는 곳'을 처음 켰을 때 한 번만 보여 주는 설명 카드(사용자 요청 2026-11-26, 지도 사용법 카드와 같은 모양·자리).
 * "확인"을 누르면 이 브라우저에서는 다시 안 뜬다(저장 실패해도 동작은 그대로).
 */
export default function BudgetHint({ active }: { active: boolean }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!active) return;
    // 예산 패널이 먼저 미끄러져 들어온 뒤에
    const t = window.setTimeout(() => {
      try {
        if (window.localStorage.getItem(KEY)) return;
      } catch {
        // 저장소를 못 쓰면 매번 보여도 괜찮다
      }
      setShow(true);
    }, 600);
    return () => window.clearTimeout(t);
  }, [active]);

  const close = () => {
    setShow(false);
    try {
      window.localStorage.setItem(KEY, "1");
    } catch {
      // 무시
    }
  };

  return (
    <SlidePresence
      value={show && active ? true : null}
      side="bottom"
      render={() => (
        <section aria-label="살 수 있는 곳 사용법" className="hm-glass w-[22rem] max-w-[calc(100vw-2rem)] rounded-2xl p-4 text-[13px] text-[#1d1d1f]">
          <p className="text-[15px] font-semibold">살 수 있는 곳</p>
          <ul className="mt-2 flex flex-col gap-1 text-[#3a3a3c]">
            <li>
              <b className="font-semibold text-[#1d1d1f]">내 예산</b> 모은 돈·연소득·생애최초 여부를 넣으면 살 수 있는 최대 집값을 계산합니다.
            </li>
            <li>
              <b className="font-semibold text-[#1d1d1f]">지도 색</b> 최근 1년 거래 중 그 집값 이하로 팔린 비율입니다.
            </li>
            <li>진할수록 예산 안 거래가 많은 동네입니다.</li>
            <li>
              <b className="font-semibold text-[#1d1d1f]">회색</b> 예산 안 거래가 없는 곳 · <b className="font-semibold text-[#1d1d1f]">빗금</b> 거래가 5건 미만인 곳
            </li>
            <li>
              <b className="font-semibold text-[#1d1d1f]">동네 클릭</b> 그 지역의 대출 규정으로 다시 계산합니다.
            </li>
            <li>입력한 값은 이 브라우저에만 기억합니다.</li>
            <li>서버에는 저장하지 않습니다.</li>
          </ul>
          <button
            type="button"
            onClick={close}
            className="mt-3 h-9 w-full rounded-xl bg-[#0071e3] text-[14px] font-semibold text-white hover:bg-[#0077ed]"
          >
            확인
          </button>
        </section>
      )}
    />
  );
}
