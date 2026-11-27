"use client";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

import { stageAt, type ZoomStage, type ZoomStageKey, ZOOM_STAGES, zoomFraction } from "@/lib/zoomScale";

const HEIGHT = 200; // 눈금 막대 높이(px)

/**
 * 확대 단계 눈금(사용자 요청 2026-11-27): 화면 가장 왼쪽에 세로로, 지금 확대가 어느 단계인지 보여 준다.
 * 단계가 바뀌는 곳(시·군·구·읍·면·동·단지·3D 시작)은 파란 선. 지금은 보기만 한다(누르거나 끌어도 지도는 그대로).
 * 나중에 조작을 붙이려면 onStage를 넘기면 된다: 단계 이름이 단추가 되어 누르면 그 단계로 간다.
 *
 * 나침반처럼 지도의 확대 변화를 직접 듣고, 표시만 바꾼다(지도 부품 전체를 다시 그리지 않음).
 */
export default function ZoomScale({ map, onStage }: { map: MapLibreMap | null; onStage?: (stage: ZoomStage) => void }) {
  const markRef = useRef<HTMLSpanElement>(null);
  const [stage, setStage] = useState<ZoomStageKey>("sido");

  useEffect(() => {
    if (!map) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const z = map.getZoom();
        if (markRef.current) markRef.current.style.bottom = `${zoomFraction(z) * HEIGHT}px`;
        setStage(stageAt(z).key); // 값이 같으면 React가 다시 그리지 않는다
      });
    };
    update();
    map.on("zoom", update);
    return () => {
      cancelAnimationFrame(raf);
      map.off("zoom", update);
    };
  }, [map]);

  return (
    <div
      role="img"
      aria-label={`지금 확대 단계: ${ZOOM_STAGES.find((s) => s.key === stage)?.label}`}
      className={`hm-glass flex select-none items-stretch gap-2 rounded-2xl py-3 pl-3 pr-3.5 text-[11px] ${onStage ? "pointer-events-auto" : "pointer-events-none"}`}
    >
      {/* 막대: 아래가 축소(시·도), 위가 확대(단지·3D) */}
      <span className="relative w-1.5 rounded-full bg-[rgba(118,118,128,0.22)]" style={{ height: HEIGHT }}>
        {ZOOM_STAGES.slice(1).map((s) => (
          <span
            key={s.key}
            aria-hidden="true"
            className="absolute -left-1 h-0.5 w-3.5 rounded-full bg-[#0a84ff]"
            style={{ bottom: `calc(${zoomFraction(s.from) * HEIGHT}px - 1px)` }}
          />
        ))}
        <span
          ref={markRef}
          aria-hidden="true"
          className="absolute left-1/2 size-3 -translate-x-1/2 translate-y-1/2 rounded-full bg-[#1d1d1f] ring-2 ring-white transition-[bottom] duration-150 ease-out motion-reduce:transition-none"
          style={{ bottom: 0 }}
        />
      </span>
      {/* 단계 이름: 단계 가운데 높이에. 지금 단계는 진하게 */}
      <span className="relative w-14" style={{ height: HEIGHT }}>
        {ZOOM_STAGES.map((s) => {
          const on = s.key === stage;
          const mid = (zoomFraction(s.from) + zoomFraction(s.to)) / 2;
          const cls = `absolute left-0 translate-y-1/2 whitespace-nowrap leading-none ${on ? "font-bold text-[#0058b0]" : "text-[#6e6e73]"}`;
          return onStage ? (
            <button key={s.key} type="button" title={s.hint} onClick={() => onStage(s)} className={`${cls} hover:text-[#1d1d1f]`} style={{ bottom: `${mid * HEIGHT}px` }}>
              {s.label}
            </button>
          ) : (
            <span key={s.key} title={s.hint} className={cls} style={{ bottom: `${mid * HEIGHT}px` }}>
              {s.label}
            </span>
          );
        })}
      </span>
    </div>
  );
}
