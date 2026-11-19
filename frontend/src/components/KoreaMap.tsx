"use client";
// "use client": 이 컴포넌트는 브라우저에서만 실행된다. MapLibre는 브라우저의 WebGL과 DOM이 필요하기 때문이다.

import "maplibre-gl/dist/maplibre-gl.css";

import { addProtocol, Map as MapLibreMap, type MapLayerMouseEvent, setWorkerUrl } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { useEffect, useRef, useState } from "react";

import ComplexPanel from "@/components/ComplexPanel";
import Legend from "@/components/Legend";
import MapControls, { type MapView } from "@/components/MapControls";
import RegionPanel from "@/components/RegionPanel";
import SearchBox from "@/components/SearchBox";
import TypeSwitch from "@/components/TypeSwitch";
import {
  fetchComplexMarkers,
  fetchMapStats,
  type HousingType,
  type MapStats,
  markersToGeoJSON,
  type RegionLevel,
  type SearchItem,
} from "@/lib/api";
import {
  buildFillColorExpression,
  formatKrw,
  NO_DATA_COLOR,
  NO_DATA_STRIPE,
  perPyeong,
  valuedCodes,
} from "@/lib/colors";
import { KOREA_INITIAL_VIEW, KOREA_MAX_BOUNDS } from "@/lib/config";
import { clampZoomToLevel, LEVEL_ZOOM, levelForZoom } from "@/lib/levels";
import {
  BASEMAP_VECTOR_SOURCE,
  BASEMAPS,
  carryOverlay,
  fillOpacity,
  KOREAN_NAME,
  RAIL_FILTER,
  STATION_FILTER,
} from "@/lib/mapStyle";
import { stripePattern } from "@/lib/pattern";

/** 행정구역 경계 타일. scripts/build-tiles.sh가 만들어 frontend/public/tiles/에 둔다(배포 때는 S3·CloudFront). */
const REGIONS_TILES_PATH = "/tiles/regions.pmtiles";

const LEVELS: RegionLevel[] = ["sido", "sigungu", "dong"];

/** 이 확대 단계부터 단지 마커를 보여 준다(동네 색칠 위에 단지가 겹쳐 보임). backend 범위 상한(0.25도)보다 좁은 화면이다. */
const MARKER_MIN_ZOOM = 14;
const EMPTY_FC = { type: "FeatureCollection" as const, features: [] };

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
  const [selectedComplexId, setSelectedComplexId] = useState<number | null>(null);
  const [view, setView] = useState<MapView>({ basemap: "price", priceStrength: 1, transit: true, buildings3d: false });
  const basemapRef = useRef(view.basemap);

  // 1) 지도 만들기: 배경 지도 + 행정구역 타일 + 단계별 색칠 레이어
  useEffect(() => {
    if (!containerRef.current) return;
    initMapLibre();

    const map = new MapLibreMap({
      container: containerRef.current,
      style: BASEMAPS.price.url,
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
      // "데이터 부족" 빗금 무늬 이미지(코드로 생성). 배경 지도를 바꾸면 이미지가 지워지므로
      // 지도가 이 이미지를 찾을 때마다(styleimagemissing) 다시 넣는다.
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
          {
            ...common,
            id: `hm-fill-${lv}`,
            type: "fill",
            paint: {
              "fill-color": NO_DATA_COLOR,
              // 단지 마커가 보이는 단계(14~)에서는 동네 색을 옅게 해 길·지명·마커가 잘 보이게 한다
              "fill-opacity": fillOpacity(1) as unknown as number,
            },
          },
          firstLabel,
        );
        // 대표값이 없는 지역 위에 빗금을 깐다. 처음에는 아무 지역도 고르지 않고(빈 목록),
        // 시세를 받은 뒤 "값이 있는 지역이 아닌 곳"으로 필터를 바꾼다.
        map.addLayer(
          {
            ...common,
            id: `hm-nodata-${lv}`,
            type: "fill",
            filter: ["all", ["==", ["get", "level"], lv], ["in", ["get", "code"], ["literal", []]]] as unknown as never,
            paint: { "fill-pattern": "no-data-stripe" },
          },
          firstLabel,
        );
        map.addLayer(
          {
            ...common,
            id: `hm-line-${lv}`,
            type: "line",
            paint: { "line-color": "#ffffff", "line-width": lv === "dong" ? 0.4 : 0.8, "line-opacity": 0.8 },
          },
          firstLabel,
        );
        // 선택한 지역 테두리(처음에는 아무 지역도 고르지 않는 조건)
        map.addLayer(
          {
            ...common,
            id: `hm-selected-${lv}`,
            type: "line",
            filter: ["==", ["get", "code"], ""] as unknown as never,
            paint: { "line-color": "#171717", "line-width": 2.5 },
          },
          firstLabel,
        );
        map.on("click", `hm-fill-${lv}`, (e: MapLayerMouseEvent) => {
          // 단지 마커를 누른 경우에는 그 아래 동네 클릭을 무시한다(마커 클릭이 처리한다)
          if (map.queryRenderedFeatures(e.point, { layers: ["hm-complex-circles"] }).length > 0) return;
          const f = e.features?.[0];
          if (f) {
            setSelectedComplexId(null);
            setSelectedCode(String(f.properties.code));
          }
        });
        map.on("mouseenter", `hm-fill-${lv}`, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", `hm-fill-${lv}`, () => (map.getCanvas().style.cursor = ""));
      }
      // 단지 마커: 화면 범위의 단지를 API에서 받아 채운다(아래 effect 3)
      map.addSource("complexes", { type: "geojson", data: EMPTY_FC });
      map.addLayer({
        id: "hm-complex-circles",
        type: "circle",
        source: "complexes",
        minzoom: MARKER_MIN_ZOOM,
        paint: { "circle-radius": 5, "circle-color": "#171717", "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 },
      });
      map.addLayer({
        id: "hm-complex-labels",
        type: "symbol",
        source: "complexes",
        minzoom: MARKER_MIN_ZOOM,
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["Noto Sans Regular"], // 배경 지도(positron)가 제공하는 글꼴. 한글도 그려진다
          "text-size": 11,
          "text-offset": [0, 1.1],
          "text-anchor": "top",
          "text-optional": true, // 겹치면 글자만 숨기고 점은 남긴다
        },
        paint: { "text-color": "#171717", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });
      // 지하철·철도 노선과 역: 배경 지도 데이터(OpenMapTiles)를 그대로 쓰되, 시세 색 위에서도 보이게 진하게 그린다.
      map.addLayer(
        {
          id: "hm-rail",
          type: "line",
          source: BASEMAP_VECTOR_SOURCE,
          "source-layer": "transportation",
          filter: RAIL_FILTER as never,
          minzoom: 9,
          paint: {
            "line-color": "#1d4ed8",
            "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1, 14, 3] as unknown as number,
            "line-opacity": 0.85,
          },
        },
        firstLabel,
      );
      map.addLayer({
        id: "hm-station-dots",
        type: "circle",
        source: BASEMAP_VECTOR_SOURCE,
        "source-layer": "poi",
        filter: STATION_FILTER as never,
        minzoom: 11,
        paint: { "circle-radius": 4, "circle-color": "#ffffff", "circle-stroke-color": "#1d4ed8", "circle-stroke-width": 2 },
      });
      map.addLayer({
        id: "hm-station-labels",
        type: "symbol",
        source: BASEMAP_VECTOR_SOURCE,
        "source-layer": "poi",
        filter: STATION_FILTER as never,
        minzoom: 12,
        layout: {
          "text-field": KOREAN_NAME as never,
          "text-font": ["Noto Sans Bold"],
          "text-size": 11,
          "text-offset": [0, -1.1],
          "text-anchor": "bottom",
          "text-optional": true,
        },
        paint: { "text-color": "#1e3a8a", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });
      // 3D 건물: 배경 지도의 건물 높이(render_height)로 세운다. 처음에는 꺼 둔다(visibility none).
      map.addLayer(
        {
          id: "hm-buildings-3d",
          type: "fill-extrusion",
          source: BASEMAP_VECTOR_SOURCE,
          "source-layer": "building",
          minzoom: 15,
          layout: { visibility: "none" },
          paint: {
            "fill-extrusion-color": "#d6d3d1",
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6] as unknown as number,
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0] as unknown as number,
            "fill-extrusion-opacity": 0.85,
          },
        },
        firstLabel,
      );
      map.on("click", "hm-complex-circles", (e: MapLayerMouseEvent) => {
        const id = e.features?.[0]?.properties.id;
        if (id != null) setSelectedComplexId(Number(id));
      });
      map.on("mouseenter", "hm-complex-circles", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "hm-complex-circles", () => (map.getCanvas().style.cursor = ""));
      setMapReady(true);
    });

    const onZoom = () => setLevel(levelForZoom(map.getZoom()));
    map.on("zoomend", onZoom);
    map.on("styleimagemissing", (e: { id: string }) => {
      if (e.id === "no-data-stripe" && !map.hasImage("no-data-stripe")) {
        map.addImage("no-data-stripe", stripePattern(NO_DATA_STRIPE));
      }
    });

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
      map.setPaintProperty(`hm-fill-${level}`, "fill-color", buildFillColorExpression(s.items, s.breaks) as never);
      // 빗금: 이 단계의 지역 중 대표값이 "없는" 곳(목록에 없거나 값이 null)
      map.setFilter(`hm-nodata-${level}`, [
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

  // 3) 단지 마커: 지도를 움직이거나 유형을 바꾸면, 충분히 확대돼 있을 때만 화면 범위의 단지를 받는다
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    let controller = new AbortController();
    const refresh = () => {
      controller.abort(); // 지도를 계속 움직이면 이전 요청은 버린다
      controller = new AbortController();
      const source = map.getSource("complexes") as { setData: (d: unknown) => void } | undefined;
      if (map.getZoom() < MARKER_MIN_ZOOM) {
        source?.setData(EMPTY_FC);
        return;
      }
      const b = map.getBounds();
      fetchComplexMarkers([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], housingType, { signal: controller.signal })
        .then((markers) =>
          source?.setData(
            markersToGeoJSON(markers, (m) =>
              m.median_per_m2 != null ? `${m.name} ${formatKrw(perPyeong(m.median_per_m2))}` : m.name,
            ),
          ),
        )
        .catch(() => undefined); // 마커는 보조 정보라 실패해도 지도는 그대로 쓴다
    };
    refresh();
    map.on("moveend", refresh);
    return () => {
      controller.abort();
      map.off("moveend", refresh);
    };
  }, [mapReady, housingType]);

  // 6) 지도 보기 설정: 배경 지도 전환(우리 레이어는 carryOverlay로 옮겨 붙임), 시세 색 진하기, 교통, 3D 건물
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    if (basemapRef.current !== view.basemap) {
      basemapRef.current = view.basemap;
      map.setStyle(BASEMAPS[view.basemap].url, {
        transformStyle: (prev, next) => carryOverlay(prev as never, next as never) as never,
      });
    }
    const apply = () => {
      for (const lv of LEVELS) {
        map.setPaintProperty(`hm-fill-${lv}`, "fill-opacity", fillOpacity(view.priceStrength) as never);
        map.setLayoutProperty(`hm-nodata-${lv}`, "visibility", view.priceStrength > 0 ? "visible" : "none");
      }
      const transit = view.transit ? "visible" : "none";
      for (const id of ["hm-rail", "hm-station-dots", "hm-station-labels"]) map.setLayoutProperty(id, "visibility", transit);
      map.setLayoutProperty("hm-buildings-3d", "visibility", view.buildings3d ? "visible" : "none");
      // 3D를 켜면 지도를 기울여 높이가 보이게 하고, 끄면 위에서 내려다본다
      map.easeTo({ pitch: view.buildings3d ? 55 : 0, duration: 600 });
    };
    // 배경 지도를 막 바꿨으면 새 스타일이 다 붙은 뒤에 적용한다
    if (map.isStyleLoaded()) apply();
    else map.once("style.load", apply);
  }, [mapReady, view]);

  // 4) 선택한 지역에 테두리를 그린다(세 단계 모두 같은 조건, 그 단계에 없는 코드는 그려지지 않음)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    for (const lv of LEVELS) map.setFilter(`hm-selected-${lv}`, ["==", ["get", "code"], selectedCode ?? ""] as never);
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
    setSelectedComplexId(null);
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
      <div
        className={`pointer-events-none absolute bottom-8 right-4 [&>*]:pointer-events-auto ${selectedCode || selectedComplexId != null ? "hidden sm:block sm:right-[26rem]" : ""}`}
      >
        <MapControls value={view} onChange={setView} />
      </div>
      {/* 단지 상세가 열려 있으면 그것을, 아니면 지역 상세를 보여 준다 */}
      {selectedComplexId != null && (
        <div className="absolute inset-x-4 bottom-8 flex justify-center sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-4">
          <ComplexPanel
            complexId={selectedComplexId}
            onClose={() => setSelectedComplexId(null)}
            onOpenRegion={(code) => {
              setSelectedComplexId(null);
              setSelectedCode(code);
            }}
          />
        </div>
      )}
      {/* 지역 상세: 유형을 바꾸면 같은 지역의 다른 유형 시세로 다시 불러온다 */}
      {selectedCode && selectedComplexId == null && (
        <div className="absolute inset-x-4 bottom-8 flex justify-center sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-4">
          <RegionPanel code={selectedCode} housingType={housingType} onClose={() => setSelectedCode(null)} />
        </div>
      )}
    </div>
  );
}
