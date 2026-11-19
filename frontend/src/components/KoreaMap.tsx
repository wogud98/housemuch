"use client";
// "use client": 이 컴포넌트는 브라우저에서만 실행된다. MapLibre는 브라우저의 WebGL과 DOM이 필요하기 때문이다.

import "maplibre-gl/dist/maplibre-gl.css";

import { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef } from "react";

import { KOREA_INITIAL_VIEW, KOREA_MAX_BOUNDS } from "@/lib/config";

/**
 * 배경 지도: OpenFreeMap "positron"(밝은 회색 톤). 키·가입 없이 무료로 쓰는 OpenStreetMap 기반 벡터 지도다.
 * - 시세 색이 돋보이도록 색이 거의 없는 스타일을 고른다(미니멀 원칙).
 * - 무보증 무료 서비스라 바뀌거나 중단될 수 있다. 배포 전에 대안(직접 호스팅 등)을 검토한다(ADR-0003).
 * - 지도 오른쪽 아래의 OpenStreetMap 출처 표시는 지우지 않는다(이용 조건).
 */
const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

export default function KoreaMap() {
  // 지도를 그릴 <div>를 가리키는 참조. React가 화면에 붙인 뒤에야 값이 생긴다.
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: BASEMAP_STYLE,
      center: KOREA_INITIAL_VIEW.center,
      zoom: KOREA_INITIAL_VIEW.zoom,
      maxBounds: KOREA_MAX_BOUNDS,
    });

    // 컴포넌트가 화면에서 사라질 때 지도를 정리한다. 안 하면 WebGL 메모리가 계속 쌓인다.
    return () => map.remove();
  }, []);

  return <div ref={containerRef} className="h-full w-full" aria-label="대한민국 지도" />;
}
