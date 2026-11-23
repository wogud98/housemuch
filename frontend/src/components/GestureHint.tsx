"use client";

import { useEffect, useState } from "react";

import SlidePresence from "@/components/SlidePresence";

const KEY = "hm.gestureHintSeen";

/**
 * 처음 온 사람에게 한 번만 보여 주는 마우스 사용법(오른쪽 여러 번 클릭은 알아채기 어렵다).
 * 마우스가 있는 기기에서만. "확인"을 누르면 이 브라우저에서는 다시 안 뜬다(저장 실패해도 동작은 그대로).
 */
export default function GestureHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    // 화면이 다 뜬 뒤 잠깐 있다가(지도부터 보이게)
    const t = window.setTimeout(() => {
      if (!window.matchMedia("(pointer: fine)").matches) return;
      try {
        if (window.localStorage.getItem(KEY)) return;
      } catch {
        // 저장소를 못 쓰면 매번 보여도 괜찮다
      }
      setShow(true);
    }, 1200);
    return () => window.clearTimeout(t);
  }, []);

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
      value={show ? true : null}
      side="bottom"
      render={() => (
        <section aria-label="지도 사용법" className="hm-glass w-[22rem] rounded-2xl p-4 text-[13px] text-[#1d1d1f]">
          <p className="text-[15px] font-semibold">지도 사용법</p>
          <ul className="mt-2 flex flex-col gap-1 text-[#3a3a3c]">
            <li>
              <b className="font-semibold text-[#1d1d1f]">더블클릭</b> 지역을 화면에 꽉 차게
            </li>
            <li>
              <b className="font-semibold text-[#1d1d1f]">오른쪽 클릭</b> 한 번: 선택 해제 · 두 번: 이전 화면 · 세 번: 첫 화면
            </li>
            <li>
              <b className="font-semibold text-[#1d1d1f]">오른쪽 버튼으로 끌기</b> 지도 돌리기·기울이기
            </li>
            <li>
              <b className="font-semibold text-[#1d1d1f]">Esc</b> 선택 해제
            </li>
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
