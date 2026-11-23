"use client";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef } from "react";

import { easeInOutCubic } from "@/lib/motion";

/**
 * 나침반(애플 지도 방식). 오른쪽 마우스로 끌어(또는 두 손가락으로) 지도를 돌리면 바늘이 함께 돌고,
 * 지도가 기울면 나침반도 눕는다. 누르면 북쪽이 위로 오게 되돌린다(사용자 요청 2026-11-23).
 *
 * 지도가 움직이는 매 순간 React 화면 전체를 다시 그리지 않도록, 나침반 요소의 transform만 직접 바꾼다.
 */
export default function Compass({ map }: { map: MapLibreMap | null }) {
  const dialRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!map) return;
    const update = () => {
      const bearing = map.getBearing();
      const pitch = map.getPitch();
      if (dialRef.current) {
        dialRef.current.style.transform = `rotateX(${(pitch * 0.6).toFixed(1)}deg) rotate(${(-bearing).toFixed(1)}deg)`;
      }
      if (buttonRef.current) {
        const deg = Math.round(((bearing % 360) + 360) % 360);
        buttonRef.current.setAttribute("aria-label", deg === 0 ? "나침반: 북쪽이 위" : `북쪽으로 되돌리기 (지금 ${deg}° 돌아감)`);
      }
    };
    update();
    map.on("rotate", update);
    map.on("pitch", update);
    return () => {
      map.off("rotate", update);
      map.off("pitch", update);
    };
  }, [map]);

  return (
    <button
      ref={buttonRef}
      type="button"
      title="오른쪽 마우스로 끌면 지도가 돌아갑니다. 누르면 북쪽이 위로"
      aria-label="나침반: 북쪽이 위"
      onClick={() => {
        // 이미 북쪽이면 움직이지 않는다. '동작 줄이기' 설정이면 바로
        if (!map || Math.abs(map.getBearing()) < 0.5) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        map.easeTo({ bearing: 0, duration: reduce ? 0 : 500, easing: easeInOutCubic });
      }}
      className="hm-glass grid size-11 place-items-center rounded-full [perspective:120px]"
    >
      <span ref={dialRef} className="block size-9 origin-center" aria-hidden="true">
        <svg viewBox="0 0 36 36" width="36" height="36">
          {/* 회전 중심(18,18)에 바늘 한가운데가 오게: 북쪽(빨강)·남쪽(회색)이 위아래 같은 길이, N은 북쪽 끝 위 */}
          <text x="18" y="7.6" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#1d1d1f">
            N
          </text>
          <path d="M18 9.5 L21.2 18 L14.8 18 Z" fill="#ff3b30" />
          <path d="M18 26.5 L21.2 18 L14.8 18 Z" fill="#8e8e93" />
          <circle cx="18" cy="18" r="1.6" fill="#ffffff" />
        </svg>
      </span>
    </button>
  );
}
