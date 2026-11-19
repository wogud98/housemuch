"use client";
// "use client": 이 컴포넌트는 브라우저에서만 실행된다. MapLibre는 브라우저의 WebGL과 DOM이 필요하기 때문이다.

import "maplibre-gl/dist/maplibre-gl.css";

import { addProtocol, Map as MapLibreMap, type MapLayerMouseEvent, setWorkerUrl } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { useEffect, useRef, useState } from "react";

import Legend from "@/components/Legend";
import RegionPanel from "@/components/RegionPanel";
import SearchBox from "@/components/SearchBox";
import TypeSwitch from "@/components/TypeSwitch";
import { fetchMapStats, type HousingType, type MapStats, type RegionLevel, type SearchItem } from "@/lib/api";
import { buildFillColorExpression, NO_DATA_COLOR, NO_DATA_STRIPE, valuedCodes } from "@/lib/colors";
import { KOREA_INITIAL_VIEW, KOREA_MAX_BOUNDS } from "@/lib/config";
import { clampZoomToLevel, LEVEL_ZOOM, levelForZoom } from "@/lib/levels";
import { stripePattern } from "@/lib/pattern";

/**
 * 배경 지도: OpenFreeMap "positron"(밝은 회색 톤). 키·가입 없이 무료로 쓰는 OpenStreetMap 기반 벡터 지도다.
 * - 시세 색이 돋보이도록 색이 거의 없는 스타일을 고른다(미니멀 원칙).
 * - 무보증 무료 서비스라 바뀌거나 중단될 수 있다. 배포 전에 대안(직접 호스팅 등)을 검토한다(ADR-0003).
 * - 지도 오른쪽 아래의 OpenStreetMap 출처 표시는 지우지 않는다(이용 조건).
 */
const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

/** 행정구역 경계 타일. scripts/build-tiles.sh가 만들어 frontend/public/tiles/에 둔다(배포 때는 S3·CloudFront). */
const REGIONS_TILES_PATH = "/tiles/regions.pmtiles";

const LEVELS: RegionLevel[] = ["sido", "sigungu", "dong"];

/** maplibre worker 파일 주소. scripts/copy-maplibre-worker.mjs가 복사해 둔다(번들링 때문에 기본 주소가 틀어진다). */
const MAPLIBRE_WORKER_URL = "/vendor/maplibre-gl-worker.mjs";

// 앱 전체에서 한 번만 하는 설정:
// - worker 주소 지정
// - PMTiles 프로토콜 등록: "pmtiles://주소" 로 시작하는 타일 요청을 이 객체가 처리한다(파일의 필요한 부분만 Range 요청으로 읽음).
let initialized = false;
function initMapLibre() {
  if (initialized) return;
  setWorkerUrl(MAPLIBRE_WORKER_URL);
  addProtocol("pmtiles", new Protocol().tile);
  initialized = true;
}

export default function KoreaMap() {
  // 지도를 그릴 <div>를 가리키는 참조. React가 화면에 붙인 뒤에야 값이 생긴다.
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  // 받은 시세를 (단계, 유형)별로 기억해 같은 요청을 반복하지 않는다.
  const cacheRef = useRef(new globalThis.Map<string, MapStats>());

  const [mapReady, setMapReady] = useState(false);
  const [level, setLevel] = useState<RegionLevel>(levelForZoom(KOREA_INITIAL_VIEW.zoom));
  const [housingType, setHousingType] = useState<HousingType>("apartment");
  const [stats, setStats] = useState<MapStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);

  // 1) 지도 만들기: 배경 지도 + 행정구역 타일 + 단계별 색칠 레이어
  useEffect(() => {
    if (!containerRef.current) return;
    initMapLibre();

    const map = new MapLibreMap({
      container: containerRef.current,
      style: BASEMAP_STYLE,
      center: KOREA_INITIAL_VIEW.center,
      zoom: KOREA_INITIAL_VIEW.zoom,
      maxBounds: KOREA_MAX_BOUNDS,
    });
    mapRef.current = map;
    // 개발 모드에서만: 브라우저 콘솔·자동 화면 점검 스크립트가 지도 상태를 읽을 수 있게 노출한다.
    // 운영 빌드에서는 이 줄이 빠진다(NODE_ENV가 production이면 조건이 거짓).
    if (process.env.NODE_ENV === "development") {
      (window as unknown as { __hmMap?: MapLibreMap }).__hmMap = map;
    }

    map.on("load", () => {
      map.addSource("regions", {
        type: "vector",
        url: `pmtiles://${window.location.origin}${REGIONS_TILES_PATH}`,
        attribution: '<a href="https://www.vworld.kr" target="_blank" rel="noreferrer">브이월드</a> 행정구역',
      });
      // "데이터 부족" 빗금 무늬 이미지(코드로 생성)
      map.addImage("no-data-stripe", stripePattern(NO_DATA_STRIPE));
      // 배경 지도의 글자(지명) 아래에 색을 깔아야 지명이 가려지지 않는다.
      const firstLabel = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
      for (const lv of LEVELS) {
        const zoom = LEVEL_ZOOM[lv];
        const common = {
          source: "regions",
          "source-layer": "regions",
          filter: ["==", ["get", "level"], lv] as unknown as never,
          minzoom: zoom.min,
          maxzoom: zoom.max,
        };
        map.addLayer(
          { ...common, id: `fill-${lv}`, type: "fill", paint: { "fill-color": NO_DATA_COLOR, "fill-opacity": 0.72 } },
          firstLabel,
        );
        // 대표값이 없는 지역 위에 빗금을 깐다. 처음에는 아무 지역도 고르지 않고(빈 목록),
        // 시세를 받은 뒤 "값이 있는 지역이 아닌 곳"으로 필터를 바꾼다.
        map.addLayer(
          {
            ...common,
            id: `nodata-${lv}`,
            type: "fill",
            filter: ["all", ["==", ["get", "level"], lv], ["in", ["get", "code"], ["literal", []]]] as unknown as never,
            paint: { "fill-pattern": "no-data-stripe" },
          },
          firstLabel,
        );
        map.addLayer(
          {
            ...common,
            id: `line-${lv}`,
            type: "line",
            paint: { "line-color": "#ffffff", "line-width": lv === "dong" ? 0.4 : 0.8, "line-opacity": 0.8 },
          },
          firstLabel,
        );
        // 선택한 지역 테두리(처음에는 아무 지역도 고르지 않는 조건)
        map.addLayer(
          {
            ...common,
            id: `selected-${lv}`,
            type: "line",
            filter: ["==", ["get", "code"], ""] as unknown as never,
            paint: { "line-color": "#171717", "line-width": 2.5 },
          },
          firstLabel,
        );
        map.on("click", `fill-${lv}`, (e: MapLayerMouseEvent) => {
          const f = e.features?.[0];
          if (f) setSelectedCode(String(f.properties.code));
        });
        map.on("mouseenter", `fill-${lv}`, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", `fill-${lv}`, () => (map.getCanvas().style.cursor = ""));
      }
      setMapReady(true);
    });

    const onZoom = () => setLevel(levelForZoom(map.getZoom()));
    map.on("zoomend", onZoom);

    // 컴포넌트가 화면에서 사라질 때 지도를 정리한다. 안 하면 WebGL 메모리가 계속 쌓인다.
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2) 단계·유형이 바뀌면 시세를 받아(캐시 우선) 그 단계 레이어에 색을 입힌다.
  useEffect(() => {
    if (!mapReady) return;
    const key = `${level}:${housingType}`;
    const controller = new AbortController();
    const apply = (s: MapStats) => {
      const map = mapRef.current;
      if (!map) return;
      map.setPaintProperty(`fill-${level}`, "fill-color", buildFillColorExpression(s.items, s.breaks) as never);
      // 빗금: 이 단계의 지역 중 대표값이 "없는" 곳(목록에 없거나 값이 null)
      map.setFilter(`nodata-${level}`, [
        "all",
        ["==", ["get", "level"], level],
        ["!", ["in", ["get", "code"], ["literal", valuedCodes(s.items)]]],
      ] as never);
      setStats(s);
      setError(null);
    };
    const cached = cacheRef.current.get(key);
    if (cached) {
      apply(cached);
      return;
    }
    fetchMapStats({ level, type: housingType }, { signal: controller.signal })
      .then((s) => {
        cacheRef.current.set(key, s);
        apply(s);
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : "시세를 불러오지 못했습니다");
      });
    return () => controller.abort();
  }, [mapReady, level, housingType]);

  // 4) 선택한 지역에 테두리를 그린다(세 단계 모두 같은 조건, 그 단계에 없는 코드는 그려지지 않음)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    for (const lv of LEVELS) map.setFilter(`selected-${lv}`, ["==", ["get", "code"], selectedCode ?? ""] as never);
  }, [mapReady, selectedCode]);

  // 5) 검색 결과를 고르면: 그 지역 범위로 이동(그 단계가 보이게 확대 조정) → 상세 패널 열기
  const onSearchSelect = (item: SearchItem) => {
    const map = mapRef.current;
    if (map && item.bbox) {
      const camera = map.cameraForBounds(item.bbox, { padding: 60 });
      if (camera) {
        map.flyTo({ ...camera, zoom: clampZoomToLevel(item.level, camera.zoom ?? map.getZoom()), duration: 800 });
      }
    }
    if (item.housing_type) setHousingType(item.housing_type); // 단지를 골랐으면 그 단지의 유형으로
    setSelectedCode(item.code);
  };

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" aria-label="대한민국 시세 지도" />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-start gap-2 p-4 pt-16 [&>*]:pointer-events-auto">
        <SearchBox onSelect={onSearchSelect} />
        <TypeSwitch value={housingType} onChange={setHousingType} />
        {error && (
          <p role="alert" className="rounded-md bg-white/95 px-3 py-1.5 text-sm text-red-700 shadow">
            {error}. 잠시 뒤 다시 시도해 주세요.
          </p>
        )}
      </div>
      <div className="pointer-events-none absolute bottom-8 left-4 [&>*]:pointer-events-auto">
        <Legend stats={stats} />
      </div>
      {/* 지역 상세: 유형을 바꾸면 같은 지역의 다른 유형 시세로 다시 불러온다 */}
      {selectedCode && (
        <div className="absolute inset-x-4 bottom-8 flex justify-center sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-4">
          <RegionPanel code={selectedCode} housingType={housingType} onClose={() => setSelectedCode(null)} />
        </div>
      )}
    </div>
  );
}
