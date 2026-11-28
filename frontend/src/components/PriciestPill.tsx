"use client";

import { type Map as MapLibreMap, type MapSourceDataEvent, Marker } from "maplibre-gl";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  type PillCandidate,
  PILL_LIFT,
  PILL_LINE_HEIGHT,
  PILL_PADDING,
  PILL_TEXT_SIZE,
  pickPriciest,
  pillPerspectiveScale,
  pillText,
} from "@/lib/complexMarkers";
import { COMPLEX_MIN_ZOOM } from "@/lib/zoomScale";

/** KoreaMap의 단지 소스·점 레이어. 점은 알약이 겹쳐 숨겨져도 남아서 "화면에 보이는 단지"를 빠짐없이 센다 */
const COMPLEX_SOURCE = "complexes";
const COMPLEX_DOT_LAYER = "hm-complex-circles";

/** 화면에서 가장 비싼 단지(황금 알약으로 그릴 것) */
export interface PriciestPick {
  id: number;
  name: string;
  short: string;
  full: string;
  lngLat: [number, number];
}

const samePick = (a: PriciestPick | null, b: PriciestPick | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.id === b.id &&
    a.short === b.short &&
    a.full === b.full &&
    a.lngLat[0] === b.lngLat[0] &&
    a.lngLat[1] === b.lngLat[1]);

/**
 * 지금 화면 안 단지 중 알약 값이 가장 큰 하나(고르는 규칙은 lib/complexMarkers pickPriciest).
 * 다시 고르는 때: 지도가 멈췄을 때(moveend)와 단지 데이터가 다 그려질 준비가 됐을 때(주택 유형을 바꾸거나 화면을 옮겨
 * 새로 받은 데이터 포함). 움직이는 중에는 고르지 않는다(멈추면 moveend가 고른다). 단지 단계(확대 14) 아래면 없음.
 * 지도 테마(지역 색)는 알약 값과 상관없어 다시 고를 일이 없다.
 */
export function usePriciestPick(map: MapLibreMap | null): PriciestPick | null {
  const [pick, setPick] = useState<PriciestPick | null>(null);
  useEffect(() => {
    if (!map) return;
    const choose = () => {
      if (map.isMoving()) return;
      const feats =
        map.getZoom() >= COMPLEX_MIN_ZOOM && map.getLayer(COMPLEX_DOT_LAYER)
          ? map.queryRenderedFeatures({ layers: [COMPLEX_DOT_LAYER] })
          : [];
      // 눈에 보이는 단지만: 점 자리 맨 위가 지도(그림·지도 마커)일 때. 오른쪽 패널·확대 눈금·위 막대에 가린 단지는
      // 고르지 않는다(가린 곳에 황금 알약이 숨던 것, 2026-11-28)
      const box = map.getCanvas().getBoundingClientRect();
      const holder = map.getCanvasContainer();
      // 점과 그 위 알약 가운데(띄운 높이 + 글자 반 줄) 둘 다 보여야(알약만 위 막대·화면 밖에 걸려 잘리던 것)
      const pillMid = PILL_LIFT + PILL_PADDING[2] + (PILL_TEXT_SIZE * PILL_LINE_HEIGHT) / 2;
      const visibleAt = (x: number, y: number) => {
        const top = document.elementFromPoint(box.left + x, box.top + y);
        return top != null && holder.contains(top);
      };
      const onScreen = (lng: number, lat: number) => {
        const pt = map.project([lng, lat]);
        // 알약 좌우 끝(짧은 가격 글자 기준 약 ±20px)까지: 패널 옆 좁은 틈에 걸쳐 반만 보이던 것
        const y = pt.y - pillMid;
        return visibleAt(pt.x, pt.y) && visibleAt(pt.x - 20, y) && visibleAt(pt.x, y) && visibleAt(pt.x + 20, y);
      };
      const best = pickPriciest(
        feats.flatMap((f): (PillCandidate & { pick: PriciestPick })[] => {
          const p = f.properties;
          if (f.geometry.type !== "Point") return [];
          const [lng, lat] = f.geometry.coordinates;
          if (!onScreen(lng, lat)) return [];
          return [
            {
              id: Number(p.id),
              perM2: typeof p.per_m2 === "number" ? p.per_m2 : null,
              n: Number(p.n) || 0,
              pick: { id: Number(p.id), name: String(p.name), short: String(p.short), full: String(p.full), lngLat: [lng, lat] },
            },
          ];
        }),
      );
      const next = best?.pick ?? null;
      setPick((prev) => (samePick(prev, next) ? prev : next));
    };
    const onData = (e: MapSourceDataEvent) => {
      if (e.sourceId === COMPLEX_SOURCE && e.isSourceLoaded) choose();
    };
    map.on("moveend", choose);
    map.on("sourcedata", onData);
    choose();
    // 지도는 그대로인데 위에 뜨는 것(오른쪽 패널·범례·상담창)이 바뀌면 다시 고른다: 고른 뒤에 뜬 범례 밑에
    // 황금 알약이 숨던 것(2026-11-28). 패널이 미끄러져 들어오는 시간(약 0.3초) 뒤에 한 번
    const root = map.getContainer().parentElement;
    let again: number | undefined;
    const observer = new MutationObserver(() => {
      window.clearTimeout(again);
      again = window.setTimeout(choose, 500);
    });
    if (root) observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      window.clearTimeout(again);
      map.off("moveend", choose);
      map.off("sourcedata", onData);
    };
  }, [map]);
  return pick;
}

/**
 * 3D 화면에서 가장 비싼 단지의 황금 알약(사용자 요청 2026-11-28): 지도 알약과 같은 글·같은 크기에 황금 테두리,
 * 테두리를 따라 빛이 흐르고 모서리 픽셀 별이 반짝인다(움직임 줄이기면 멈춘 황금 테두리, globals.css .hm-gold-pill).
 *
 * 지도 알약(WebGL)은 테두리를 움직이게 할 수 없어 그 자리에 HTML 마커로 얹는다. 아래 지도 알약은 KoreaMap이 투명하게
 * 하되 자리는 남기고 먼저 놓아서(effect 10), 다른 알약이 황금 알약 밑으로 겹쳐 들어오지 않는다.
 * 기울인 지도는 먼 알약을 작게 그리므로 같은 배율(pillPerspectiveScale)을 카메라가 움직일 때마다 맞춘다.
 * 누르면 지도 알약을 누른 것과 같이 그 단지를 연다(onSelect). 누르기가 지도로 올라가면 그 아래 지역도 함께 골라지므로
 * 누르기·두 번 누르기만 막고, 끌기·휠은 지도 알약처럼 지도로 넘긴다.
 */
export default function PriciestPill({
  map,
  pick,
  selected,
  onSelect,
}: {
  map: MapLibreMap | null;
  pick: PriciestPick | null;
  selected: boolean;
  onSelect: (id: number) => void;
}) {
  const [el] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));
  // 알약 글자는 정수 확대 단계마다 정해진다(지도 알약도 타일 단계에서 글자를 고름) → 단계가 바뀔 때만 다시 그린다
  const [zoomStep, setZoomStep] = useState(0);
  // 카메라가 움직일 때마다 바뀌는 배율·숨김은 React로 다시 그리지 않고 이 상자에 바로 쓴다
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    const types = ["click", "dblclick"];
    for (const t of types) el.addEventListener(t, stop);
    return () => {
      for (const t of types) el.removeEventListener(t, stop);
    };
  }, [el]);

  // 그리기 전에 자리·배율·글자를 맞춘다(새 단지로 바뀐 첫 화면에 옛 배율·짧은 글자가 잠깐 보이지 않게)
  useLayoutEffect(() => {
    if (!map || !el || !pick) return;
    const marker = new Marker({ element: el, anchor: "center" }).setLngLat(pick.lngLat).addTo(map);
    // 다른 지도 마커(보물상자)보다 아래: 마커는 나중에 붙은 것이 위라, 지도 그림 바로 다음으로 옮긴다
    const canvas = map.getCanvas();
    if (canvas.parentElement === el.parentElement) canvas.after(el);
    const update = () => {
      const z = map.getZoom();
      setZoomStep(Math.floor(z));
      const box = boxRef.current;
      if (!box) return;
      // 단지 단계 아래로 축소하는 중에는 지도 알약처럼 바로 숨긴다(데이터는 멈춘 뒤에야 비워진다)
      box.style.visibility = z < COMPLEX_MIN_ZOOM ? "hidden" : "";
      const pad = map.getPadding();
      const height = map.getContainer().clientHeight;
      const scale = pillPerspectiveScale({
        pitchDeg: map.getPitch(),
        fovDeg: map.getVerticalFieldOfView(),
        height,
        centerY: (pad.top ?? 0) + (height - (pad.top ?? 0) - (pad.bottom ?? 0)) / 2,
        y: map.project(pick.lngLat).y,
      });
      box.style.setProperty("--hm-pill-scale", scale.toFixed(3));
    };
    update();
    map.on("move", update);
    map.on("resize", update);
    return () => {
      map.off("move", update);
      map.off("resize", update);
      marker.remove();
    };
  }, [map, el, pick]);

  if (!el || !pick) return null;
  return createPortal(
    // 점(지도 좌표)을 기준으로 배율을 준다: 지도 알약도 점을 중심으로 커지고 작아진다
    <div ref={boxRef} className="hm-gold-pill-anchor">
      <button
        type="button"
        onClick={() => onSelect(pick.id)}
        title="이 화면에서 가장 비싼 곳"
        aria-label={`이 화면에서 가장 비싼 곳: ${pick.name}, 평당 ${pick.short}`}
        data-selected={selected || undefined}
        className="hm-gold-pill"
        style={{ bottom: PILL_LIFT }}
      >
        {pillText(pick, zoomStep)}
        <PixelSparkle />
      </button>
    </div>,
    el,
  );
}

/** 모서리에서 반짝이는 픽셀 별(7×7 격자, globals.css .hm-twinkle). 움직임 줄이기면 멈춰 보인다 */
function PixelSparkle() {
  return (
    <svg
      aria-hidden="true"
      width="9"
      height="9"
      viewBox="0 0 7 7"
      shapeRendering="crispEdges"
      className="hm-twinkle pointer-events-none absolute -right-[5px] -top-[6px]"
    >
      <path fill="#5c3b00" d="M3 0h1v1H3zM3 6h1v1H3zM0 3h1v1H0zM6 3h1v1H6zM2 1h1v1H2zM4 1h1v1H4zM1 2h1v1H1zM5 2h1v1H5zM1 4h1v1H1zM5 4h1v1H5zM2 5h1v1H2zM4 5h1v1H4z" />
      <path fill="#fff6c2" d="M3 1h1v5H3zM1 3h5v1H1z" />
      <path fill="#ffffff" d="M3 3h1v1H3z" />
    </svg>
  );
}
