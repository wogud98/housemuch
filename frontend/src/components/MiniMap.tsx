"use client";

import { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

import { fetchRegionOutline } from "@/lib/api";
import { boundsOf } from "@/lib/mapGestures";
import { BASEMAP_VECTOR_SOURCE } from "@/lib/mapStyle";
import {
  type Bounds,
  boundsCenter,
  capByMain,
  edgePointer,
  glide,
  type MiniCamera,
  miniMapCamera,
  type LngLat,
  MINIMAP_FOLLOW_ZOOM,
  MINIMAP_SIZE,
  miniMapStyle,
  MINIMAP_FADE_MS,
  outlineFeature,
  pickedProps,
  PICKED_SLOTS,
  type PickedSlot,
  svgPoints,
} from "@/lib/miniMap";

/** 지금 보는 지점이 속한 동과 그 바깥 경계 */
interface MiniMapTarget {
  code: string;
  geometry: { type: string; coordinates: unknown } | null;
}

/** 동 경계(가벼운 z9 벌)를 한 번 받으면 다시 받지 않는다(지도를 오가며 같은 동을 여러 번 지나도) */
const outlineCache = new Map<string, Promise<MiniMapTarget["geometry"]>>();
function outlineOf(code: string): Promise<MiniMapTarget["geometry"]> {
  let p = outlineCache.get(code);
  if (!p) {
    p = fetchRegionOutline(code, "z9")
      .then(([lod]) => lod?.geometry ?? null)
      .catch(() => {
        outlineCache.delete(code); // 실패는 기억하지 않는다(다음에 다시)
        return null;
      });
    outlineCache.set(code, p);
  }
  return p;
}

/** 보는 범위·보는 지점 색: 진한 먹색 점선(흰 테두리 위). 파랑·주황은 큰 지도에서 고른 지역 테두리 몫이라 겹치지 않게(2026-11-28) */
const VIEW_COLOR = "#1d1d1f";

/**
 * 3D 단계 미니맵(사용자 요청 2026-11-28): 큰 지도가 지금 보는 지점이 속한 동 전체(라임)·둘레 동 경계와 이름·지금 보는 범위
 * (화면 네 귀퉁이를 땅에 내린 다각형이라 기울기·회전이 그대로 보임)와 보는 지점, 위에 "지금 보는 곳" 동 이름.
 * 고른 지역·오른쪽 패널과 상관없이 단지·3D 단계면 늘 보인다(사용자 요청 2026-11-28, 예전엔 고른 동만 보여 줌).
 *
 * - 두 번째 MapLibre 지도(조작 끔, 같은 PMTiles 경계·이름, lib/miniMap miniMapStyle). 이 부품이 화면에 있을 때만 만들고
 *   사라지면 없앤다(WebGL 맥락을 놓아 줌). 보일지는 KoreaMap이 정한다(lib/miniMap miniMapVisible).
 * - 어느 동인지: 미니맵이 그린 동 경계 타일에서 보는 지점 아래 동을 찾는다(미니맵 그리기가 멈출 때마다, idle). 동이 바뀌면
 *   그 동 경계를 받아(z9 벌, 한 번 받으면 기억) 동 전체가 들어오게 맞춘다. 받는 동안은 앞 동 그림을 그대로 둔다.
 *   보는 지점이 지금 동 경계 상자 밖이면 동을 찾을 때까지 보는 지점을 가운데에 두고 따라간다.
 * - 큰 지도가 움직이면(move) 다음 화면 갱신(requestAnimationFrame)에 한 번만 다시 그린다. 보는 범위는 작업 스레드를 거치는
 *   GeoJSON 대신 SVG로 그린다: 미니맵 좌표(project)로 바로 옮겨 같은 프레임에 그려지고, 늦게 따라오지 않는다.
 * - 누르면 큰 지도가 그 지점으로 간다(onJump). 키보드로 누르면 지금 동 가운데로.
 * - PMTiles 프로토콜·작업 스레드 주소는 큰 지도가 먼저 등록해 둔다(이 부품은 큰 지도 인스턴스를 받은 뒤에만 뜬다).
 */
export default function MiniMap({
  map,
  chosen,
  chosenColor,
  onJump,
}: {
  map: MapLibreMap;
  /** 큰 지도에서 고른 지역의 테두리(없으면 null): 미니맵에 보이면 큰 지도 선택 테두리와 같은 색으로 그린다 */
  chosen: MiniMapTarget["geometry"];
  /** 큰 지도 선택 테두리 색(테마에 따라 파랑·주황, 색 구분 돕기면 검정 — lib/mapTheme themeSelectionColor) */
  chosenColor: string;
  onJump: (to: LngLat) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const miniRef = useRef<MapLibreMap | null>(null);
  // 지금 그리고 있는 동(받은 테두리가 있는 마지막 것)과 그 경계 상자
  const shownRef = useRef<MiniMapTarget | null>(null);
  const boundsRef = useRef<Bounds | null>(null);
  const lookCodeRef = useRef<string | null>(null); // 마지막으로 찾은 보는 지점의 동(받는 중 포함)
  const slotRef = useRef<PickedSlot>("a"); // 지금 보이는 강조 벌(바뀔 때 다른 벌이 나타나고 이 벌은 사라진다)
  const [place, setPlace] = useState<string | null>(null); // "강남구 역삼동"
  const scheduleRef = useRef<() => void>(() => {});
  const casingRef = useRef<SVGPolygonElement>(null);
  const quadRef = useRef<SVGPolygonElement>(null);
  const lookRef = useRef<SVGGElement>(null);
  const arrowRef = useRef<SVGGElement>(null);

  // 1) 미니맵 지도: 큰 지도가 바뀌지 않는 한 하나만. 보는 동이 바뀌면 데이터만 바꿔 끼운다
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const c = map.getCenter();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mini = new MapLibreMap({
      container: el,
      style: miniMapStyle({
        origin: window.location.origin,
        glyphs: map.getGlyphs() ?? undefined,
        code: "",
        outline: null,
        fadeMs: reduce ? 0 : MINIMAP_FADE_MS,
        water: map.getSource(BASEMAP_VECTOR_SOURCE)?.serialize(),
      }),
      center: [c.lng, c.lat],
      zoom: capByMain(MINIMAP_FOLLOW_ZOOM, map.getZoom()),
      interactive: false, // 끌기·휠·키보드 없음(누르기는 위 단추가 받는다)
      attributionControl: false, // 같은 자료의 출처는 큰 지도가 보여 준다
      fadeDuration: 0, // 이름이 깜빡이며 나타나지 않게(움직임 줄이기와도 맞음)
      renderWorldCopies: false,
      trackResize: false, // 크기 고정
    });
    // 스타일을 다 읽은 뒤에 소스를 바꿀 수 있다: 그 사이 받아 둔 동이 있으면 그때 맞추고 한 번 더 그린다
    mini.once("style.load", () => {
      if (shownRef.current) applyTarget(mini, shownRef.current, slotRef);
      scheduleRef.current();
    });
    // 보는 지점 아래 동 찾기: 미니맵을 그릴 때마다(0.25초에 한 번까지)와 큰 지도가 멈출 때. 미니맵 그리기가 다 멈추기(idle)나
    // 타일 도착(sourcedata)을 기다리면 큰 지도가 3D 타일을 받는 동안 한참 늦거나 그린 뒤가 아니라 못 찾았다
    const findLookDong = () => {
      const look = map.getCenter();
      const p = mini.project(look);
      // 틀 밖이거나 경계 타일을 아직 다 받지 못했으면 다음 기회에(받는 중에 "강·바다"로 잘못 알지 않게)
      if (p.x < 0 || p.y < 0 || p.x > MINIMAP_SIZE || p.y > MINIMAP_SIZE || !mini.isSourceLoaded("regions")) return;
      const f = mini.queryRenderedFeatures([p.x, p.y], { layers: ["land"] })[0];
      const code = f?.properties?.code;
      if (typeof code !== "string") {
        // 동 경계 밖(강·바다): 앞 동 강조를 지우고 보는 지점을 따라간다
        if (lookCodeRef.current === "") return;
        lookCodeRef.current = "";
        setPlace("강·바다 위");
        shownRef.current = null;
        boundsRef.current = null;
        applyTarget(mini, { code: "", geometry: null }, slotRef);
        scheduleRef.current();
        return;
      }
      // 이름: 지역 이름 타일의 "구 동"(없으면 경계 타일의 동 이름). 보는 지점이 강·호수 위면 앞에 "강 위"
      const label = mini.querySourceFeatures("labels", { sourceLayer: "labels", filter: ["==", ["get", "code"], code] })[0]
        ?.properties?.label;
      const name = typeof label === "string" ? label : String(f.properties.name ?? "");
      const onWater = mini.getLayer("water") != null && mini.queryRenderedFeatures([p.x, p.y], { layers: ["water"] }).length > 0;
      setPlace(onWater ? `강 위 · ${name}` : name);
      if (code === lookCodeRef.current) return;
      lookCodeRef.current = code;
      void outlineOf(code).then((geometry) => {
        const b = geometry ? boundsOf(geometry) : null;
        if (lookCodeRef.current !== code || !b) return; // 그사이 다른 동으로 옮겨 갔거나 경계가 없음
        shownRef.current = { code, geometry };
        boundsRef.current = b;
        if (mini.getSource("selection")) applyTarget(mini, shownRef.current, slotRef);
        scheduleRef.current();
      });
    };
    // 0.25초에 한 번까지: 그 안에 또 오면 남은 시간 뒤에 한 번 더(타일이 다 들어온 마지막 그리기를 놓치지 않게)
    let lastTry = 0;
    let trailing = 0;
    const onRender = () => {
      const wait = 250 - (performance.now() - lastTry);
      if (wait > 0) {
        if (!trailing) trailing = window.setTimeout(onRender, wait);
        return;
      }
      window.clearTimeout(trailing);
      trailing = 0;
      lastTry = performance.now();
      findLookDong();
    };
    // 큰 지도가 멈추면 미니맵이 따라 옮겨진 다음 그림(requestAnimationFrame, 그리기 3보다 뒤)에서 찾는다
    let moveRaf = 0;
    const onMoveEnd = () => {
      cancelAnimationFrame(moveRaf);
      moveRaf = requestAnimationFrame(findLookDong);
    };
    mini.on("render", onRender);
    mini.on("idle", findLookDong); // 다 그렸을 때 한 번 더(빠뜨림 방지)
    map.on("moveend", onMoveEnd);
    miniRef.current = mini;
    // 개발 모드에서만: 자동 화면 점검 스크립트가 미니맵 상태를 읽을 수 있게(큰 지도의 __hmMap과 같은 방식, 운영 빌드에서는 빠짐)
    const debug = window as unknown as { __hmMiniMap?: MapLibreMap };
    if (process.env.NODE_ENV === "development") debug.__hmMiniMap = mini;
    scheduleRef.current();
    return () => {
      cancelAnimationFrame(moveRaf);
      window.clearTimeout(trailing);
      mini.off("render", onRender);
      mini.off("idle", findLookDong);
      map.off("moveend", onMoveEnd);
      mini.remove();
      miniRef.current = null;
      if (debug.__hmMiniMap === mini) delete debug.__hmMiniMap;
    };
  }, [map]);

  // 2) 큰 지도에서 고른 지역 테두리와 그 색(사용자 요청 2026-11-28: 보는 동은 라임, 고른 지역은 큰 지도와 같은 색 선)
  useEffect(() => {
    const mini = miniRef.current;
    if (!mini) return;
    const apply = () => {
      (mini.getSource("chosen") as { setData: (d: unknown) => void } | undefined)?.setData(outlineFeature(chosen));
      if (mini.getLayer("chosen-line")) mini.setPaintProperty("chosen-line", "line-color", chosenColor);
    };
    // 스타일을 읽었는지는 소스가 있는지로 본다(isStyleLoaded는 타일을 받는 동안에도 거짓이라, 이미 지나간 style.load를 기다렸다)
    if (mini.getSource("chosen")) apply();
    else mini.once("style.load", apply);
    return () => {
      mini.off("style.load", apply);
    };
  }, [chosen, chosenColor]);

  // 3) 큰 지도를 따라 그린다: 보는 범위(네 귀퉁이), 보는 지점, 미니맵 가운데·확대.
  //    미니맵 카메라는 목표(lib/miniMap miniMapCamera)로 순간 이동하지 않고 미끄러진다(glide): 동 경계를 넘어 다른 동으로
  //    맞출 때 뚝 끊기던 것(사용자 요청 2026-11-28). 움직임 줄이기면 바로
  useEffect(() => {
    let raf = 0;
    let cam: MiniCamera | null = null;
    let last = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 큰 지도 화면 크기는 크기가 바뀔 때만 잰다(움직이는 매 프레임마다 레이아웃을 읽지 않게)
    const box = map.getContainer();
    let size = [box.clientWidth, box.clientHeight];
    const draw = (now: number) => {
      raf = 0;
      const mini = miniRef.current;
      if (!mini) return;
      const c = map.getCenter();
      const look: LngLat = [c.lng, c.lat];
      const target = miniMapCamera(boundsRef.current, look, map.getZoom());
      cam = cam == null || reduce ? target : glide(cam, target, last ? now - last : 16);
      mini.jumpTo({ center: cam.center, zoom: cam.zoom });
      // 목표에 닿을 때까지 다음 그림에서 이어 간다(닿으면 멈춤 — glide가 목표 그 자체를 돌려준다)
      if (cam !== target) {
        last = now;
        raf = requestAnimationFrame(draw);
      } else last = 0;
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
    if (!mini) return;
    // 키보드(Enter·Space)로 누르면 자리가 없어(detail 0) 지금 동 가운데로
    if (e.detail === 0) {
      const b = boundsRef.current;
      if (b) onJump(boundsCenter(b));
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const ll = mini.unproject([e.clientX - r.left, e.clientY - r.top]);
    onJump([ll.lng, ll.lat]);
  };

  const where = place ?? "지금 보는 곳";
  return (
    // 픽셀 테마 틀: 진한 1.5px 테두리 + 블록 그림자(로고·확대 단계 눈금과 같은 표현). 위에 지금 보는 동 이름 띠
    <div className="border-[1.5px] border-[#1d1d1f] bg-[#f4f4f1] shadow-[3px_3px_0_#2c2c2e]" style={{ width: MINIMAP_SIZE + 3 }}>
      <p
        className="flex items-baseline gap-1 truncate border-b-[1.5px] border-[#1d1d1f] bg-white px-1.5 py-0.5 text-[11px] leading-[16px]"
        aria-live="polite"
      >
        <span className="shrink-0 text-[#6e6e73]">지금 보는 곳</span>
        <b className="truncate font-bold text-[#1d1d1f]">{place ?? "…"}</b>
      </p>
      <div className="relative" style={{ width: MINIMAP_SIZE, height: MINIMAP_SIZE }}>
        <div ref={boxRef} style={{ width: MINIMAP_SIZE, height: MINIMAP_SIZE }} aria-hidden="true" />
        <svg
          width={MINIMAP_SIZE}
          height={MINIMAP_SIZE}
          className="pointer-events-none absolute left-0 top-0 overflow-hidden"
          aria-hidden="true"
        >
          {/* 보는 범위: 흰 테두리를 먼저 깔아 어느 바탕에서도 또렷하게 */}
          <polygon ref={casingRef} fill="none" stroke="#ffffff" strokeWidth={4.5} strokeLinejoin="round" />
          <polygon
            ref={quadRef}
            fill={VIEW_COLOR}
            fillOpacity={0.06}
            stroke={VIEW_COLOR}
            strokeWidth={1.5}
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
          {/* 보는 지점(큰 지도 가운데): 속이 빈 픽셀 네모(동 이름 위에 와도 글자가 비쳐 보이게). 흰 테두리 → 파란 테두리 */}
          <g ref={lookRef} fill="none" shapeRendering="crispEdges">
            <rect x={-5} y={-5} width={10} height={10} stroke="#ffffff" strokeWidth={4} />
            <rect x={-5} y={-5} width={10} height={10} stroke={VIEW_COLOR} strokeWidth={2} />
          </g>
          {/* 보는 지점이 틀 밖이면 가장자리에 그쪽을 가리키는 화살표(오른쪽이 0°). 처음엔 숨김, 그리기(3)가 켜고 끈다 */}
          <g ref={arrowRef} display="none">
            <path d="M8 0 L-6 -7 L-3 0 L-6 7 Z" fill="none" stroke="#ffffff" strokeWidth={4} strokeLinejoin="round" />
            <path d="M8 0 L-6 -7 L-3 0 L-6 7 Z" fill="#c2ff2e" stroke={VIEW_COLOR} strokeWidth={1.5} strokeLinejoin="miter" />
          </g>
        </svg>
        <button
          type="button"
          onClick={jump}
          aria-label={`미니맵: ${where} 둘레. 누른 곳으로 지도를 옮깁니다`}
          title={`${where} 둘레 지도예요.\n점선은 지금 보는 범위예요.\n누르면 그곳으로 옮겨요.`}
          className="absolute left-0 top-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a84ff]"
          style={{ width: MINIMAP_SIZE, height: MINIMAP_SIZE }}
        />
      </div>
    </div>
  );
}

/**
 * 보는 동 강조(라임 면·바깥 경계선)를 바꾼다: 쉬고 있던 벌에 새 동을 넣어 나타나게 하고, 지금 벌은 사라지게 한다
 * (투명도 전환은 스타일의 *-opacity-transition, 사용자 요청 2026-11-28: 경계를 넘을 때 뚝 바뀌지 않게).
 * 이름 굵기·크기는 바로 바꾼다(값은 처음 스타일과 같은 lib/miniMap pickedProps).
 */
function applyTarget(mini: MapLibreMap, target: MiniMapTarget, slot: { current: PickedSlot }) {
  const from = PICKED_SLOTS[slot.current];
  const nextKey: PickedSlot = slot.current === "a" ? "b" : "a";
  const to = PICKED_SLOTS[nextKey];
  const src = mini.getSource(to.source) as { setData: (d: unknown) => void } | undefined;
  src?.setData(outlineFeature(target.geometry));
  const p = pickedProps(target.code);
  if (mini.getLayer(to.fill)) {
    mini.setFilter(to.fill, p.fillFilter as never);
    mini.setPaintProperty(to.fill, "fill-opacity", 0.9);
  }
  if (mini.getLayer(to.line)) mini.setPaintProperty(to.line, "line-opacity", 1);
  if (mini.getLayer(from.fill)) mini.setPaintProperty(from.fill, "fill-opacity", 0);
  if (mini.getLayer(from.line)) mini.setPaintProperty(from.line, "line-opacity", 0);
  slot.current = nextKey;
  if (mini.getLayer("names")) {
    mini.setLayoutProperty("names", "text-font", p.textFont as never);
    mini.setLayoutProperty("names", "text-size", p.textSize as never);
    mini.setLayoutProperty("names", "symbol-sort-key", p.sortKey as never);
    mini.setLayoutProperty("names", "text-anchor", p.textAnchor as never);
    mini.setLayoutProperty("names", "text-offset", p.textOffset as never);
    mini.setPaintProperty("names", "text-color", p.textColor as never);
  }
}
