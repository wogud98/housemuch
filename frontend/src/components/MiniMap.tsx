"use client";

import { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef } from "react";

import { boundsOf } from "@/lib/mapGestures";
import {
  type Bounds,
  boundsCenter,
  edgePointer,
  type LngLat,
  MINIMAP_SIZE,
  miniMapStyle,
  miniMapZoom,
  outlineFeature,
  pickedProps,
  svgPoints,
} from "@/lib/miniMap";

/** 고른 동과 그 바깥 경계(큰 지도의 선택 테두리 데이터를 그대로 받는다. KoreaMap 선택 테두리 effect가 한 곳에서 받아 둔다) */
export interface MiniMapTarget {
  code: string;
  geometry: { type: string; coordinates: unknown } | null;
}

/** 보는 범위·보는 지점 색: 사이트 강조 파랑(고른 동의 라임·진한 테두리와 겹치지 않게) */
const VIEW_COLOR = "#0a84ff";

/**
 * 3D 단계 미니맵(사용자 요청 2026-11-28): 고른 동 전체(라임)·둘레 동 경계와 이름·큰 지도가 지금 보는 범위(화면 네 귀퉁이를
 * 땅에 내린 다각형이라 기울기·회전이 그대로 보임)와 보는 지점. 보는 지점이 틀 밖이면 가장자리 화살표로 방향만.
 *
 * - 두 번째 MapLibre 지도(조작 끔, 같은 PMTiles 경계·이름, lib/miniMap miniMapStyle). 이 부품이 화면에 있을 때만 만들고
 *   사라지면 없앤다(WebGL 맥락을 놓아 줌). 보일지는 KoreaMap이 정한다(lib/miniMap miniMapCode).
 * - 큰 지도가 움직이면(move) 다음 화면 갱신(requestAnimationFrame)에 한 번만 다시 그린다. 보는 범위는 작업 스레드를 거치는
 *   GeoJSON 대신 SVG로 그린다: 미니맵 좌표(project)로 바로 옮겨 같은 프레임에 그려지고, 늦게 따라오지 않는다.
 * - target은 code의 선택 테두리(받는 중이면 null). 다른 동으로 바꾸는 동안에는 앞 동 그림을 그대로 두고, 처음부터 없으면 틀만 보인다.
 * - 누르면 큰 지도가 그 지점으로 간다(onJump). 키보드로 누르면 고른 동 가운데로.
 * - PMTiles 프로토콜·작업 스레드 주소는 큰 지도가 먼저 등록해 둔다(이 부품은 큰 지도 인스턴스를 받은 뒤에만 뜬다).
 */
export default function MiniMap({
  map,
  code,
  target,
  name,
  onJump,
}: {
  map: MapLibreMap;
  code: string;
  target: MiniMapTarget | null;
  name: string | null;
  onJump: (to: LngLat) => void;
}) {
  const viewRef = useRef<HTMLDivElement>(null); // 지도 칸 + 보는 범위(테두리를 받기 전에는 숨김)
  const boxRef = useRef<HTMLDivElement>(null);
  const miniRef = useRef<MapLibreMap | null>(null);
  // 지금 그리고 있는 동(받은 테두리가 있는 마지막 것)과 그 경계 상자
  const shownRef = useRef<MiniMapTarget | null>(null);
  const boundsRef = useRef<Bounds | null>(null);
  const codeRef = useRef(code);
  const scheduleRef = useRef<() => void>(() => {});
  const casingRef = useRef<SVGPolygonElement>(null);
  const quadRef = useRef<SVGPolygonElement>(null);
  const lookRef = useRef<SVGGElement>(null);
  const arrowRef = useRef<SVGGElement>(null);

  // 1) 미니맵 지도: 큰 지도가 바뀌지 않는 한 하나만. 고른 동이 바뀌면 아래 2)가 데이터만 바꿔 끼운다
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    // 고른 동의 테두리를 받기 전에는 비워 둔다(아직 맞출 자리가 없어 세계 전체가 비치지 않게)
    if (viewRef.current) viewRef.current.style.visibility = shownRef.current ? "" : "hidden";
    const mini = new MapLibreMap({
      container: el,
      style: miniMapStyle({ origin: window.location.origin, glyphs: map.getGlyphs() ?? undefined, code: codeRef.current, outline: null }),
      interactive: false, // 끌기·휠·키보드 없음(누르기는 위 단추가 받는다)
      attributionControl: false, // 같은 자료의 출처는 큰 지도가 보여 준다
      fadeDuration: 0, // 이름이 깜빡이며 나타나지 않게(움직임 줄이기와도 맞음)
      renderWorldCopies: false,
      trackResize: false, // 크기 고정
    });
    // 스타일을 다 읽은 뒤에 소스를 바꿀 수 있다: 그 사이 받아 둔 동이 있으면 그때 맞추고 한 번 더 그린다
    mini.once("style.load", () => {
      if (shownRef.current) applyTarget(mini, shownRef.current);
      scheduleRef.current();
    });
    miniRef.current = mini;
    // 개발 모드에서만: 자동 화면 점검 스크립트가 미니맵 상태를 읽을 수 있게(큰 지도의 __hmMap과 같은 방식, 운영 빌드에서는 빠짐)
    const debug = window as unknown as { __hmMiniMap?: MapLibreMap };
    if (process.env.NODE_ENV === "development") debug.__hmMiniMap = mini;
    scheduleRef.current();
    return () => {
      mini.remove();
      miniRef.current = null;
      if (debug.__hmMiniMap === mini) delete debug.__hmMiniMap;
    };
  }, [map]);

  // 2) 고른 동의 테두리가 오면 강조·테두리·기준 상자를 바꾼다(받는 중이면 null → 앞 그림을 그대로 둔다)
  useEffect(() => {
    codeRef.current = code;
    const b = target ? boundsOf(target.geometry) : null;
    if (!target || !b) return;
    shownRef.current = target;
    boundsRef.current = b;
    const mini = miniRef.current;
    if (mini?.getSource("selection")) applyTarget(mini, target);
    if (viewRef.current) viewRef.current.style.visibility = "";
    scheduleRef.current();
  }, [code, target]);

  // 3) 큰 지도를 따라 그린다: 보는 범위(네 귀퉁이), 보는 지점, 미니맵 확대
  useEffect(() => {
    let raf = 0;
    // 큰 지도 화면 크기는 크기가 바뀔 때만 잰다(움직이는 매 프레임마다 레이아웃을 읽지 않게)
    const box = map.getContainer();
    let size = [box.clientWidth, box.clientHeight];
    const draw = () => {
      raf = 0;
      const mini = miniRef.current;
      const b = boundsRef.current;
      if (!mini || !b) return;
      const c = map.getCenter();
      const look: LngLat = [c.lng, c.lat];
      mini.jumpTo({ center: boundsCenter(b), zoom: miniMapZoom(b, look) });
      const [w, h] = size;
      const corners = ([[0, 0], [w, 0], [w, h], [0, h]] as const).map(([x, y]) => {
        const p = mini.project(map.unproject([x, y]));
        return [p.x, p.y] as [number, number];
      });
      const points = svgPoints(corners);
      casingRef.current?.setAttribute("points", points);
      quadRef.current?.setAttribute("points", points);
      const lp = mini.project(c);
      const arrow = edgePointer([lp.x, lp.y]);
      const lookEl = lookRef.current;
      if (lookEl) {
        lookEl.setAttribute("transform", `translate(${Math.round(lp.x)} ${Math.round(lp.y)})`); // 픽셀 칸에 맞춰 또렷하게
        lookEl.setAttribute("display", arrow ? "none" : "inline");
      }
      const arrowEl = arrowRef.current;
      if (arrowEl) {
        arrowEl.setAttribute("display", arrow ? "inline" : "none");
        if (arrow) arrowEl.setAttribute("transform", `translate(${arrow.x.toFixed(1)} ${arrow.y.toFixed(1)}) rotate(${arrow.angle.toFixed(1)})`);
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const onResize = () => {
      size = [box.clientWidth, box.clientHeight];
      schedule();
    };
    scheduleRef.current = schedule;
    schedule();
    map.on("move", schedule);
    map.on("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      scheduleRef.current = () => {};
      map.off("move", schedule);
      map.off("resize", onResize);
    };
  }, [map]);

  const jump = (e: React.MouseEvent<HTMLButtonElement>) => {
    const mini = miniRef.current;
    const b = boundsRef.current;
    if (!mini || !b) return;
    // 키보드(Enter·Space)로 누르면 자리가 없어(detail 0) 고른 동 가운데로
    if (e.detail === 0) {
      onJump(boundsCenter(b));
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const ll = mini.unproject([e.clientX - r.left, e.clientY - r.top]);
    onJump([ll.lng, ll.lat]);
  };

  const place = name ?? "고른 동";
  return (
    // 픽셀 테마 틀: 진한 1.5px 테두리 + 블록 그림자(로고·확대 단계 눈금과 같은 표현)
    <div className="relative border-[1.5px] border-[#1d1d1f] bg-[#f4f4f1] shadow-[3px_3px_0_#2c2c2e]" style={{ width: MINIMAP_SIZE + 3, height: MINIMAP_SIZE + 3 }}>
      <div ref={viewRef} className="absolute left-0 top-0" style={{ width: MINIMAP_SIZE, height: MINIMAP_SIZE }}>
        <div ref={boxRef} style={{ width: MINIMAP_SIZE, height: MINIMAP_SIZE }} aria-hidden="true" />
        <svg
          width={MINIMAP_SIZE}
          height={MINIMAP_SIZE}
          className="pointer-events-none absolute left-0 top-0 overflow-hidden"
          aria-hidden="true"
        >
          {/* 보는 범위: 흰 테두리를 먼저 깔아 어느 바탕에서도 또렷하게 */}
          <polygon ref={casingRef} fill="none" stroke="#ffffff" strokeWidth={4.5} strokeLinejoin="round" />
          <polygon ref={quadRef} fill={VIEW_COLOR} fillOpacity={0.1} stroke={VIEW_COLOR} strokeWidth={2} strokeLinejoin="round" />
          {/* 보는 지점(큰 지도 가운데): 속이 빈 픽셀 네모(동 이름 위에 와도 글자가 비쳐 보이게). 흰 테두리 → 파란 테두리 */}
          <g ref={lookRef} fill="none" shapeRendering="crispEdges">
            <rect x={-5} y={-5} width={10} height={10} stroke="#ffffff" strokeWidth={4} />
            <rect x={-5} y={-5} width={10} height={10} stroke={VIEW_COLOR} strokeWidth={2} />
          </g>
          {/* 보는 지점이 틀 밖이면 가장자리에 그쪽을 가리키는 화살표(오른쪽이 0°). 처음엔 숨김, 그리기(3)가 켜고 끈다 */}
          <g ref={arrowRef} display="none">
            <path d="M8 0 L-6 -7 L-3 0 L-6 7 Z" fill="none" stroke="#ffffff" strokeWidth={4} strokeLinejoin="round" />
            <path d="M8 0 L-6 -7 L-3 0 L-6 7 Z" fill={VIEW_COLOR} stroke="#1d1d1f" strokeWidth={1.5} strokeLinejoin="miter" />
          </g>
        </svg>
      </div>
      <button
        type="button"
        onClick={jump}
        aria-label={`미니맵: ${place} 둘레. 누른 곳으로 지도를 옮깁니다`}
        title={`${place} 둘레 지도예요.\n파란 선은 지금 보는 범위예요.\n누르면 그곳으로 옮겨요.`}
        className="absolute left-0 top-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a84ff]"
        style={{ width: MINIMAP_SIZE, height: MINIMAP_SIZE }}
      />
    </div>
  );
}

/** 고른 동 강조(라임 면)·이름·바깥 경계선을 바꿔 끼운다(값은 처음 스타일과 같은 lib/miniMap pickedProps) */
function applyTarget(mini: MapLibreMap, target: MiniMapTarget) {
  const src = mini.getSource("selection") as { setData: (d: unknown) => void } | undefined;
  src?.setData(outlineFeature(target.geometry));
  const p = pickedProps(target.code);
  if (mini.getLayer("picked")) mini.setFilter("picked", p.fillFilter as never);
  if (mini.getLayer("names")) {
    mini.setLayoutProperty("names", "text-font", p.textFont as never);
    mini.setLayoutProperty("names", "text-size", p.textSize as never);
    mini.setLayoutProperty("names", "symbol-sort-key", p.sortKey as never);
    mini.setLayoutProperty("names", "text-anchor", p.textAnchor as never);
    mini.setLayoutProperty("names", "text-offset", p.textOffset as never);
    mini.setPaintProperty("names", "text-color", p.textColor as never);
  }
}
