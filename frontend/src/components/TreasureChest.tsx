"use client";

import { type Map as MapLibreMap, Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import HatReveal from "@/components/HatReveal";
import PixelChest from "@/components/PixelChest";
import Presence from "@/components/Presence";
import type { ChestResult, HatTier } from "@/lib/api";
import { CHANCE, canOpen, FRESH, LIFETIME_MS, tick } from "@/lib/chestSpawn";
import { equipHat, openChest, useWardrobe } from "@/lib/wardrobe";
import { oddsText } from "@/lib/wardrobeOdds";

const COMPLEX_LAYER = "hm-complex-circles"; // KoreaMap 단지 동그라미

/**
 * 지도 위 보물상자(specs/002 US-1·US-2): 단지 단계에서 둘러본 시간이 쌓이면 가끔 화면 안 단지 옆에 나타난다(lib/chestSpawn).
 * 지도 좌표에 붙어 지도와 함께 움직이고, 60초가 지나거나 화면 밖으로 나가면 사라진다. 아래에 지금 확률.
 * 누르면 흔들리다 열리고 결과 카드(무엇이 나올지는 서버가 정함).
 */
export default function TreasureChest({ map }: { map: MapLibreMap | null }) {
  const w = useWardrobe();
  const wRef = useRef(w);
  useEffect(() => {
    wRef.current = w;
  }, [w]);
  const [spot, setSpot] = useState<[number, number] | null>(null);
  const spotRef = useRef(spot);
  useEffect(() => {
    spotRef.current = spot;
  }, [spot]);
  const [el] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));
  const [opening, setOpening] = useState(false);
  const [result, setResult] = useState<ChestResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // 둘러본 시간 세기(5초마다) → 2분마다 30%로 나타남
  useEffect(() => {
    if (!map) return;
    let browse = FRESH;
    let lastMoveAt: number | null = null;
    const onMove = () => {
      lastMoveAt = Date.now();
    };
    map.on("move", onMove);
    const id = window.setInterval(() => {
      const now = Date.now();
      const r = tick(browse, now, { zoom: map.getZoom(), lastMoveAt, visible: document.visibilityState === "visible" });
      browse = r.browse;
      if (!r.roll || spotRef.current || !canOpen(wRef.current, now) || Math.random() >= CHANCE) return;
      const feats = map.getLayer(COMPLEX_LAYER) ? map.queryRenderedFeatures({ layers: [COMPLEX_LAYER] }) : [];
      const pick = feats.length ? feats[Math.floor(Math.random() * feats.length)] : null;
      const at = pick?.geometry.type === "Point" ? (pick.geometry.coordinates as [number, number]) : map.getCenter().toArray();
      setSpot([at[0], at[1]]);
    }, 5_000);
    return () => {
      map.off("move", onMove);
      window.clearInterval(id);
    };
  }, [map]);

  // 개발 모드에서만: 화면 점검용으로 지금 바로 띄우기(window.__hmSpawnChest()). 운영 빌드에는 들어가지 않는다
  useEffect(() => {
    if (process.env.NODE_ENV === "production" || !map) return;
    const w = window as unknown as { __hmSpawnChest?: () => void };
    w.__hmSpawnChest = () => setSpot(map.getCenter().toArray() as [number, number]);
    return () => {
      delete w.__hmSpawnChest;
    };
  }, [map]);

  // 상자만 눌리게: 상자 표시는 지도 틀 안에 있어 누르기가 지도까지 올라가면 아래 지역도 함께 골라진다
  // (사용자 보고 2026-11-28). 상자 안 단추의 누르기(React)는 이 요소에서 먼저 처리되고, 지도로는 올라가지 않는다
  useEffect(() => {
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    const types = ["mousedown", "mouseup", "click", "dblclick", "pointerdown", "pointerup", "touchstart", "touchend", "contextmenu"];
    for (const t of types) el.addEventListener(t, stop);
    return () => {
      for (const t of types) el.removeEventListener(t, stop);
    };
  }, [el]);

  // 지도에 붙이기 + 60초 뒤·화면 밖이면 사라짐
  useEffect(() => {
    if (!map || !el || !spot) return;
    const marker = new Marker({ element: el, anchor: "bottom", offset: [18, -6] }).setLngLat(spot).addTo(map);
    const gone = window.setTimeout(() => setSpot(null), LIFETIME_MS);
    const onMoveEnd = () => {
      if (!map.getBounds().contains(spot)) setSpot(null);
    };
    map.on("moveend", onMoveEnd);
    return () => {
      marker.remove();
      window.clearTimeout(gone);
      map.off("moveend", onMoveEnd);
    };
  }, [map, el, spot]);

  // 안내(오늘 다 엶·10분 대기 등)는 3초 뒤 저절로 닫는다
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => setMessage(null), 3_000);
    return () => window.clearTimeout(t);
  }, [message]);

  const open = async () => {
    if (opening) return;
    setOpening(true);
    const [r] = await Promise.all([openChest(), new Promise((res) => window.setTimeout(res, 1000))]); // 흔들림을 보여 준 뒤
    setOpening(false);
    setSpot(null);
    if (typeof r === "string") setMessage(r);
    else setResult(r);
  };

  return (
    <>
      {el &&
        spot &&
        createPortal(
          <button
            type="button"
            onClick={() => void open()}
            aria-label="보물상자 열기"
            className="hm-chest-bob flex cursor-pointer flex-col items-center gap-0.5"
          >
            <span className={opening ? "hm-chest-shake" : ""}>
              <PixelChest size={46} open={opening} />
            </span>
            {w && (
              <span className="whitespace-nowrap border border-[#1d1d1f] bg-white/95 px-1 text-[10px] font-bold tabular-nums text-[#1d1d1f]">
                {oddsText(w.odds)}
              </span>
            )}
          </button>,
          el,
        )}
      {result && (
        <HatReveal
          hat={result.hat}
          tier={result.tier as HatTier | null}
          title="보물상자를 열었어요!"
          onWear={() => {
            if (result.hat) void equipHat(result.hat);
            setResult(null);
          }}
          onClose={() => setResult(null)}
        />
      )}
      <Presence
        value={message}
        render={(m, cls) => (
          <div
            role="status"
            className={`${cls} hm-retro-bubble fixed left-1/2 top-24 z-[60] -translate-x-1/2`}
            onClick={() => setMessage(null)}
          >
            {m}
          </div>
        )}
      />
    </>
  );
}
