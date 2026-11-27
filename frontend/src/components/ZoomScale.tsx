"use client";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

import { cellsPath } from "@/lib/pixelArt";
import { stageAt, type ZoomStage, type ZoomStageKey, ZOOM_STAGES, zoomFraction } from "@/lib/zoomScale";

const HEIGHT = 200; // 눈금 막대 높이(px)
const CELL = 2; // 픽셀 한 칸(px): 포인터는 이 칸 단위로 움직인다

// 지금 위치 포인터: 게임 메뉴의 고르기 화살표(▶) 모양. # 테두리, o 채움(사이트 커서와 같은 형광 연두)
const POINTER = ["##...", "#o#..", "#oo#.", "#ooo#", "#oo#.", "#o#..", "##..."];
const POINTER_OUTLINE = cellsPath(POINTER, "#");
const POINTER_FILL = cellsPath(POINTER, "o");
const POINTER_W = POINTER[0].length * CELL;
const POINTER_H = POINTER.length * CELL;

/**
 * 확대 단계 눈금(사용자 요청 2026-11-27): 화면 가장 왼쪽에 세로로, 지금 확대가 어느 단계인지 보여 준다.
 * 로고 테마(픽셀): 진한 테두리·블록 그림자의 막대, 단계가 바뀌는 곳은 파란 칸 선, 지금 위치는 형광 연두 픽셀 포인터.
 * 바탕 판은 두지 않고 글자 뒤에만 바탕을 둔다(사용자 의견 2026-11-27: 흰 판이 너무 눈에 띔).
 * 단계 이름은 단추: 누르면 그 단계에서 가장 축소된 확대로 간다(사용자 결정 2026-11-27, onStage).
 * 막대·포인터는 눌리지 않고 아래 지도로 통과한다(지도 끌기를 막지 않게). 다른 패널이 덮어도 된다(겹침 순서 가장 아래).
 *
 * 나침반처럼 지도의 확대 변화를 직접 듣고, 표시만 바꾼다(지도 부품 전체를 다시 그리지 않음).
 */
export default function ZoomScale({ map, onStage }: { map: MapLibreMap | null; onStage: (stage: ZoomStage) => void }) {
  const pointerRef = useRef<SVGSVGElement>(null);
  const [stage, setStage] = useState<ZoomStageKey>("sido");

  useEffect(() => {
    if (!map) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const z = map.getZoom();
        // 칸 단위로 끊어 움직인다(픽셀 테마)
        const y = Math.round((zoomFraction(z) * HEIGHT) / CELL) * CELL;
        if (pointerRef.current) pointerRef.current.style.bottom = `${y - POINTER_H / 2}px`;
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
    <div role="group" aria-label="확대 단계" className="pointer-events-none flex select-none items-stretch gap-1.5 text-[11px]">
      {/* 포인터 자리 + 막대: 아래가 축소(시·도), 위가 확대(단지·3D) */}
      <span className="relative flex gap-0.5" style={{ height: HEIGHT }}>
        <span className="relative" style={{ width: POINTER_W }}>
          <svg
            ref={pointerRef}
            width={POINTER_W}
            height={POINTER_H}
            viewBox={`0 0 ${POINTER[0].length} ${POINTER.length}`}
            shapeRendering="crispEdges"
            aria-hidden="true"
            className="hm-arrow-3d absolute left-0"
            style={{ bottom: -POINTER_H / 2 }}
          >
            <path d={POINTER_OUTLINE} fill="#1d1d1f" />
            <path d={POINTER_FILL} fill="#c2ff2e" />
          </svg>
        </span>
        <span className="relative w-2.5 border-2 border-[#1d1d1f] bg-[#f2f2f4] shadow-[2px_2px_0_#2c2c2e]">
          {ZOOM_STAGES.slice(1).map((s) => (
            <span
              key={s.key}
              aria-hidden="true"
              className="absolute -left-[5px] h-0.5 w-4 bg-[#0a84ff]"
              // 막대 테두리(2px) 안쪽 좌표라 테두리만큼 내린다
              style={{ bottom: `${zoomFraction(s.from) * HEIGHT - CELL - 1}px` }}
            />
          ))}
        </span>
      </span>
      {/* 단계 이름: 단계 가운데 높이에, 글자 뒤에만 바탕. 지금 단계는 픽셀 테두리·그림자로 */}
      <span className="relative w-16" style={{ height: HEIGHT }}>
        {ZOOM_STAGES.map((s) => {
          const on = s.key === stage;
          const mid = (zoomFraction(s.from) + zoomFraction(s.to)) / 2;
          const cls = `absolute left-0 translate-y-1/2 whitespace-nowrap px-1 py-0.5 leading-none ${
            on
              ? "border-[1.5px] border-[#1d1d1f] bg-white font-bold text-[#1d1d1f] shadow-[2px_2px_0_#2c2c2e]"
              : "bg-white/70 text-[#3a3a3c]"
          }`;
          return (
            <button
              key={s.key}
              type="button"
              aria-current={on ? "step" : undefined}
              title={`${s.label} 단계로(${s.hint})`}
              onClick={() => onStage(s)}
              className={`${cls} pointer-events-auto cursor-pointer hover:text-[#0058b0] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0a84ff]`}
              style={{ bottom: `${mid * HEIGHT}px` }}
            >
              {s.label}
            </button>
          );
        })}
      </span>
    </div>
  );
}
