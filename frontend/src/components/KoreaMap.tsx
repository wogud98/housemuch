"use client";
// "use client": 이 컴포넌트는 브라우저에서만 실행된다. MapLibre는 브라우저의 WebGL과 DOM이 필요하기 때문이다.

import "maplibre-gl/dist/maplibre-gl.css";

import { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef } from "react";

import { KOREA_INITIAL_VIEW, KOREA_MAX_BOUNDS } from "@/lib/config";

/**
 * 임시 배경 지도 스타일: MapLibre가 제공하는 데모 타일(해상도가 낮은 세계 지도).
 * TODO(ADR-0003): 이용 조건을 확인한 무료 벡터 배경 지도로 교체하고, 행정구역 PMTiles 색칠 레이어를 올린다.
 */
const TEMP_BASEMAP_STYLE = "https://demotiles.maplibre.org/style.json";

export default function KoreaMap() {
  // 지도를 그릴 <div>를 가리키는 참조. React가 화면에 붙인 뒤에야 값이 생긴다.
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: TEMP_BASEMAP_STYLE,
      center: KOREA_INITIAL_VIEW.center,
      zoom: KOREA_INITIAL_VIEW.zoom,
      maxBounds: KOREA_MAX_BOUNDS,
    });

    // 컴포넌트가 화면에서 사라질 때 지도를 정리한다. 안 하면 WebGL 메모리가 계속 쌓인다.
    return () => map.remove();
  }, []);

  return <div ref={containerRef} className="h-full w-full" aria-label="대한민국 지도" />;
}
