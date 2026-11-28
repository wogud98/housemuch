"use client";
// "use client": 이 컴포넌트는 브라우저에서만 실행된다. MapLibre는 브라우저의 WebGL과 DOM이 필요하기 때문이다.

import "maplibre-gl/dist/maplibre-gl.css";

import { addProtocol, Map as MapLibreMap, type MapLayerMouseEvent, type MapMouseEvent, setWorkerUrl } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import AuthMenu from "@/components/AuthMenu";
import JaeriAssistant from "@/components/JaeriAssistant";
import TreasureChest from "@/components/TreasureChest";
import PriciestPill, { usePriciestPick } from "@/components/PriciestPill";
import WelcomeGift from "@/components/WelcomeGift";
import LockMark from "@/components/LockMark";
import FeedbackDialog from "@/components/FeedbackDialog";
import LoginPrompt from "@/components/LoginPrompt";
import SplashLoader, { type LoadStage } from "@/components/SplashLoader";
import BudgetHint from "@/components/BudgetHint";
import BudgetLegend from "@/components/BudgetLegend";
import BudgetPanel from "@/components/BudgetPanel";
import ChatPanel from "@/components/ChatPanel";
import RedevCard, { type RedevZone } from "@/components/RedevCard";
import SegIndicator from "@/components/SegIndicator";
import SlidePresence from "@/components/SlidePresence";
import ComplexPanel from "@/components/ComplexPanel";
import Compass from "@/components/Compass";
import ZoomScale from "@/components/ZoomScale";
import GestureHint from "@/components/GestureHint";
import Legend from "@/components/Legend";
import MiniMap, { type MiniMapTarget } from "@/components/MiniMap";
import MorphBox from "@/components/MorphBox";
import MyPagePanel from "@/components/MyPagePanel";
import { PANEL_LEFT_EDGE, useSavedPanelWidth } from "@/components/PanelResizer";
import Presence from "@/components/Presence";
import MapControls, { type MapView } from "@/components/MapControls";
import RegionPanel from "@/components/RegionPanel";
import SearchBox from "@/components/SearchBox";
import TypeSwitch from "@/components/TypeSwitch";
import {
  facilitiesToGeoJSON,
  fetchComplexMarkers,
  fetchRegulatedAreas,
  regulatedAreaFor,
  type RegulatedAreas,
  fetchFacilityMarkers,
  fetchRegionOutline,
  fetchMapStats,
  affordableUrl,
  fetchComplexDetail,
  type AffordableStats,
  fetchAffordable,
  type FacilityKind,
  type OutlineLod,
  type HousingType,
  type MapStats,
  markersToGeoJSON,
  type RegionLevel,
  type SearchItem,
} from "@/lib/api";
import {
  buildFillColorExpression,
  type ColorScope,
  formatKrw,
  NO_DATA_COLOR,
  NO_DATA_STRIPE,
  perPyeong,
  valuedCodes,
  viewBreaks,
} from "@/lib/colors";
import { KOREA_INITIAL_VIEW, KOREA_MAX_BOUNDS } from "@/lib/config";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { legendLift } from "@/lib/dockLayout";
import { type ExprCache, fillFor } from "@/lib/fillPaint";
import { COMPLEX_MIN_ZOOM, stageAt, stageEntryZoom, type ZoomStage, type ZoomStageKey } from "@/lib/zoomScale";
import { type LngLat, miniMapCode } from "@/lib/miniMap";
import {
  budgetSteps,
  DEFAULT_BUDGET_THEME,
  DEFAULT_THEME,
  loadTheme,
  sameTheme,
  saveTheme,
  themeRamp,
  themeSelectionColor,
} from "@/lib/mapTheme";
import { ALL_LEVELS, type ByLevel, useLevelData } from "@/lib/useLevelData";
import { type CollapseState, INITIAL_COLLAPSE, onCompactChange, onUserToggle } from "@/lib/autoCollapse";
import { clampZoomToLevel, LEVEL_LABEL, LEVEL_ZOOM, levelForZoom, regionViewZoom } from "@/lib/levels";
import {
  BASEMAP_URL,
  BASEMAP_VECTOR_SOURCE,
  fillOpacity,
  BASEMAP_PLACE_LABEL_MINZOOM,
  BASEMAP_PLACE_LABELS,
  HIDDEN_BASEMAP_LAYERS,
  ISLAND_LABELS,
  KOREAN_NAME,
  LABELS_TILES_PATH,
  outlineLodFor,
  pitchForZoom,
  ASSIST_CASING,
  ASSIST_INK,
  REDEVELOPMENT_TILES_PATH,
  REDEV_ASSIST_FILLS,
  redevAssistImageExpression,
  REGIONS_TILES_PATH,
  redevColorExpression,
  REDEV_STAGES,
  redevNumberExpression,
  redevPaint,
  type RedevLayer,
  regulatedPaint,
  SELECTION_COLOR,
  selectionGlowOpacity,
  selectionGlowPaint,
  SELECTION_FROST,
  type SelectionFrame,
  SELECTION_WIDTH,
  selectionWidth,
  SEA_COLOR,
  SEA_LABEL_COLOR,
  SEA_LABEL_HALO,
  SEA_PATTERN_ID,
  RIVER_COLOR,
  WATER_FILL_LAYERS,
  WATER_LINE_LAYERS,
  WATER_LABEL_LAYERS,
  BOUNDARY_WIDTH,
  selectionOffset,
  subwayCasingWidth as subwayCasingWidthExpr,
  subwayWidth as subwayWidthExpr,
  selectionFrame,
  traceGradient,
  STATION_FILTER,
  SUBWAY_COLOR,
  SUBWAY_TILES_PATH,
} from "@/lib/mapStyle";
import {
  COMPLEX_HIT_RADIUS,
  drawPill,
  PILL_IMAGE,
  PILL_IMAGE_SELECTED,
  PILL_LINE_HEIGHT,
  PILL_PADDING,
  PILL_STYLES,
  PILL_TEXT_OFFSET_EM,
  PILL_TEXT_SIZE,
  pillTextExpression,
} from "@/lib/complexMarkers";
import { drawFacilityIcon, enabledKinds, FACILITY_KINDS, facilityImageId, iconImageExpression } from "@/lib/facilities";
import { fillImage, fillImageId, type PatternFill, patternImage, patternImageId, stripePattern } from "@/lib/pattern";
import { type Affordability, buildShareExpression, overBudgetFill } from "@/lib/budgetMap";
import { useColorAssist } from "@/lib/colorAssist";
import { markChatActivity } from "@/lib/assistant";
import { applyCursorScale, loadCursorScale, saveCursorScale } from "@/lib/cursorScale";
import { loadSavedView, saveView } from "@/lib/viewSession";
import { isReady, useMe } from "@/lib/session";
import { boundsOf, type CameraState, paddingAvoiding, type SelectionState, rightClickAction, RIGHT_CLICK_WINDOW_MS, ViewHistory } from "@/lib/mapGestures";
import { easeInOutCubic, MOTION, MOUSE_MOTION } from "@/lib/motion";
import { seaPattern } from "@/lib/seaTexture";

const LEVELS = ALL_LEVELS;
/** 지도를 계속 움직여 이전 요청을 취소한 것(실패가 아님) */
const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
type Scale = { breaks: number[]; scope: ColorScope };
/** 보이는 지역 기준 색을 다시 재기 전에 지도가 가만히 있어야 하는 시간(사용자 결정 2026-11-26: 1초) */
const VIEW_SCALE_QUIET_MS = 1000;
/** 범례 아래 끝과 지도 틀 아래 사이 거리(범례 className의 bottom-[calc(32px+…)]와 같아야 한다) */
const LEGEND_BOTTOM_PX = 32;
/** 지역 이름 표시 범위(확대 단계)와 글자 크기(처음→끝). 지도 색칠 단계(lib/levels LEVEL_ZOOM)와 맞춘다 */
const REGION_LABELS: { level: RegionLevel; from: number; to: number; size: [number, number] }[] = [
  { level: "sido", from: 4, to: 7, size: [11, 14] },
  { level: "sigungu", from: 7, to: 10, size: [11, 13] },
  { level: "dong", from: 12, to: 16, size: [11, 14] },
];

/** 이 확대 단계부터 단지 마커를 보여 준다(동네 색칠 위에 단지가 겹쳐 보임). backend 범위 상한(0.25도)보다 좁은 화면이다. */
// 단지 마커·생활 시설이 보이는 확대: 확대 단계 눈금과 같은 값(lib/zoomScale)
const MARKER_MIN_ZOOM = COMPLEX_MIN_ZOOM;

/** 첫 화면(한반도 전체, 북쪽이 위)으로 부드럽게 */
function resetCamera(map: MapLibreMap) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  map.easeTo({ center: KOREA_INITIAL_VIEW.center, zoom: KOREA_INITIAL_VIEW.zoom, bearing: 0, duration: reduce ? 0 : MOTION.moveMs, easing: easeInOutCubic });
}

/** 지금 카메라(이전 화면 기록용) */
function cameraOf(map: MapLibreMap): CameraState {
  const c = map.getCenter();
  return { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing() };
}
/**
 * 지도에 넣는 무늬 이미지(코드로 생성): "데이터 부족" 빗금 + 색 구분 돕기 무늬(정비구역 단계, 살 수 있는 곳 "없음").
 * 배경 지도를 바꾸면 이미지가 지워지므로 지도가 이 이미지를 찾을 때마다(styleimagemissing) 다시 넣는다
 */
const NO_DATA_IMAGE = "no-data-stripe";
const OVER_BUDGET_PATTERN = overBudgetFill(true).pattern as PatternFill;
type TileImage = { width: number; height: number; data: Uint8Array; pixelRatio: number };
// 이미지 이름 → 만들기(화면 화소 비율을 받아 그만큼 촘촘히: 레티나에서 흐리지 않게)
const MAP_IMAGES = new Map<string, (pixelRatio: number) => TileImage>([
  [NO_DATA_IMAGE, () => ({ ...stripePattern(NO_DATA_STRIPE), pixelRatio: 1 })],
  [patternImageId(OVER_BUDGET_PATTERN), (pr) => patternImage(OVER_BUDGET_PATTERN, pr)],
  ...REDEV_ASSIST_FILLS.map((f): [string, (pr: number) => TileImage] => [fillImageId(f), (pr) => fillImage(f, pr)]),
]);
function addMapImage(map: MapLibreMap, id: string): void {
  const make = MAP_IMAGES.get(id);
  if (!make || map.hasImage(id)) return; // 우리 무늬가 아니거나(배경 지도 아이콘 등) 이미 있음
  const img = make(window.devicePixelRatio || 1);
  map.addImage(id, { width: img.width, height: img.height, data: img.data }, { pixelRatio: img.pixelRatio });
}
/** lib가 만든 paint 묶음({속성: 값})을 레이어에 칠한다(색 구분 돕기 켜고 끄기: 타일을 다시 받지 않고 paint만) */
type PaintName = Parameters<MapLibreMap["setPaintProperty"]>[1];
function setPaint(map: MapLibreMap, layer: string, paint: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(paint)) map.setPaintProperty(layer, k as PaintName, v as never);
}
const REDEV_LAYER_ID: Record<RedevLayer, string> = { fill: "hm-redev-fill", assist: "hm-redev-assist", line: "hm-redev-line" };
const REDEV_NUMBER_LAYER = "hm-redev-number";
// 지역을 고르기 전 대출 계산 기준(서울특별시)
const SEOUL_CODE = "1100000000";
// 누르면 단지를 고르는 레이어(알약 + 점 주변 넓은 범위)
const COMPLEX_CLICK_LAYERS = ["hm-complex-labels", "hm-complex-hit"];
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

/** 매물 알약 위 커서: globals.css의 집 배지 화살표(터치 기기는 영향 없음). 지역 면·정비구역 위는 지도 기본 커서 */
const MAP_POINTER_CURSOR = "var(--hm-cursor-pointer)";
const INITIAL_VIEW: MapView = {
  priceStrength: 1,
  cursorScale: 1,
  facilities: {},
  theme: DEFAULT_THEME,
  budgetTheme: DEFAULT_BUDGET_THEME,
  regulated: true,
  subway: true,
  redevelopment: false,
};

export default function KoreaMap() {
  // 지도를 그릴 <div>를 가리키는 참조. React가 화면에 붙인 뒤에야 값이 생긴다.
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [level, setLevel] = useState<RegionLevel>(levelForZoom(KOREA_INITIAL_VIEW.zoom));
  // 이전 화면 기록(더블클릭 확대·검색 이동 전에 남긴다). 오른쪽 두 번 클릭으로 꺼낸다
  useSavedPanelWidth(); // 사용자가 끌어 바꾼 오른쪽 패널 폭(이 브라우저에 기억)
  // 지역 색칠은 이 한 곳(paintFills)에서만 한다(2026-11-26 정리).
  // 예전엔 시세 도착·지도 멈춤·예산 도착 세 곳이 각자 칠해서, 모드와 다른 색이 잠깐 또는 계속 남았다
  // (살 수 있는 곳에서 시세 색, 시세에서 초록). 이제 단계마다 시세 색·예산 색을 기억해 두고,
  // 지금 모드에 맞는 색을 모든 단계 레이어에 칠한다. 아직 그 단계 색이 없으면 빈 색(다른 모드 색을 남기지 않음).
  const priceExprRef = useRef<Partial<Record<RegionLevel, unknown>>>({});
  const budgetExprRef = useRef<Partial<Record<RegionLevel, unknown>>>({});
  const paintModeRef = useRef<"price" | "budget">("price");
  const paintedRef = useRef<Partial<Record<RegionLevel, unknown>>>({});
  const paintFills = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const lv of LEVELS) {
      const layer = `hm-fill-${lv}`;
      if (!map.getLayer(layer)) continue;
      const expr = fillFor(paintModeRef.current, lv, priceExprRef.current, budgetExprRef.current);
      if (paintedRef.current[lv] === expr) continue; // 같은 색이면 다시 칠하지 않음(idle 반복 방지)
      paintedRef.current[lv] = expr;
      map.setPaintProperty(layer, "fill-color", expr as never);
    }
  }, []);
  const historyRef = useRef(new ViewHistory());
  // 되돌아가기 단추를 보일지(기록이 있을 때만). 기록은 ref라 바뀔 때 이 값을 함께 맞춘다
  const [canGoBack, setCanGoBack] = useState(false);
  const syncBack = () => setCanGoBack(historyRef.current.size > 0);
  // 지도 이벤트(오른쪽 두 번 클릭)에서 최신 되돌아가기 함수를 부르려고(아래 goBack이 렌더마다 넣는다)
  const goBackRef = useRef<(duration?: number) => void>(() => {});
  const fitRegionRef = useRef<(code: string) => void>(() => {});
  const regionScrollRef = useRef(0); // 지역 패널 본문 스크롤(단지로 갔다 돌아올 때 되살림)
  const [restoreScroll, setRestoreScroll] = useState<number | null>(null);
  // 되살릴 스크롤은 되돌아간 그 지역에만: 다른 지역을 고르면 버린다
  const [restoreFor, setRestoreFor] = useState<string | null>(null);
  const [housingType, setHousingType] = useState<HousingType>("apartment");
  // 색 기준(보이는 지역끼리): 단계마다 마지막으로 잰 경계값. 그 단계 시세(stats)와 짝으로 둬서 유형이 바뀌면 저절로 무효
  const [viewScales, setViewScales] = useState<ByLevel<{ stats: MapStats; scale: Scale }>>({});
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  // 고른 지역 이름(대출 계산 패널에 "OO 기준"으로 보여 줌). 이름을 모르는 경로로 고르면 null
  const [selectedName, setSelectedName] = useState<string | null>(null);
  // 지역 선택은 코드와 이름을 늘 함께 바꾼다(2026-11-26 검토: 즐겨찾기·되돌아가기에서 코드만 바뀌어 예산 패널·의견에
  // 앞 지역 이름이 남았다). 이름을 모르면 null("선택한 지역"). 상태 setter만 쓰므로 지도 이벤트 안에서 불러도 안전
  const selectRegion = (code: string | null, name: string | null = null) => {
    setSelectedCode(code);
    setSelectedName(code ? name : null);
  };
  // 고른 지역의 선택 테두리(지금 그리는 벌). 받아 오는 곳은 선택 테두리 effect(4) 한 곳이고, 미니맵이 같은 데이터를 다시 쓴다.
  // 받지 못했으면 geometry null. 다른 지역을 고르면 새 테두리가 올 때까지 앞 지역 것이 남는다(code로 구분)
  const [selectionOutline, setSelectionOutline] = useState<MiniMapTarget | null>(null);
  // 지금 확대 단계(확대 단계 눈금의 네 단계). 미니맵은 단지·3D 단계에서만 뜬다. 단계가 바뀔 때만 다시 그린다
  const [zoomStage, setZoomStage] = useState<ZoomStageKey>(stageAt(KOREA_INITIAL_VIEW.zoom).key);
  // 지도 모드: 시세 / 살 수 있는 곳(내 예산)
  const [mode, setMode] = useState<"price" | "budget">("price");
  // 대출 규제지역(규칙 파일 기준). 지도 테두리·범례·상세 패널 배지에 쓴다
  const [regulated, setRegulated] = useState<RegulatedAreas | null>(null);
  // 살 수 있는 곳 지도 색칠: 내 예산 패널이 계산한 구분별 최대 집값(없으면 시세 색)
  const [affordability, setAffordability] = useState<Affordability | null>(null);
  // 누른 정비구역(카드로 보여 줌)
  const [redevZone, setRedevZone] = useState<RedevZone | null>(null);
  // 상담 패널: 한 번 열면 계속 두고(대화 유지) 숨길 때만 미끄러져 빠진다. 오른쪽(기본)·왼쪽에 붙일 수 있다
  const [chatMounted, setChatMounted] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatSide, setChatSide] = useState<"left" | "right">("right");
  // 범례 접기(사용자 결정 2026-11-26): 1024px보다 좁은 창에서 오른쪽 패널(지역·단지·상담)이 열렸거나,
  // 상담 창을 왼쪽에 붙였으면(창 크기와 상관없이 범례와 같은 자리) 범례를 작은 단추로 접는다
  const narrow = useMediaQuery("(max-width: 1023px)");
  const phone = useMediaQuery("(max-width: 639px)"); // 휴대폰 폭: 오른쪽 패널이 아래 시트가 된다
  // 처음 로딩 화면: 첫 시세 색까지 다 그렸는가(지도가 처음 한가해진 순간)
  const [firstPaint, setFirstPaint] = useState(false);
  const [loaderTimedOut, setLoaderTimedOut] = useState(false);
  // 재리 말풍선에서 보낸 질문(상담 패널이 열리며 이어받음)
  const [askRequest, setAskRequest] = useState<{ id: number; text: string } | null>(null);
  const [selectedComplexId, setSelectedComplexId] = useState<number | null>(null);
  // 마이페이지(오른쪽 패널, 2026-11-26). 지역·단지를 고르면 그 패널이 자리를 넘겨받는다
  const [myPageOpen, setMyPageOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false); // 의견 보내기 창
  // 화면 범위 마커가 너무 많아 서버가 일부만 보냈나(단지·시설 각각). 하나라도 그렇면 "더 확대" 안내
  const [truncated, setTruncated] = useState({ complexes: false, facilities: false });
  if (myPageOpen && (selectedCode != null || selectedComplexId != null)) setMyPageOpen(false);
  // 오른쪽 패널(지역·단지·마이페이지)이 열려 있나: 좁은 창에서 아래 단추 줄을 숨기고 범례를 접는 기준(한 곳에서 판단,
  // 2026-11-26 점검: 마이페이지가 빠져 있어 좁은 창에서 단추 줄과 겹쳤다)
  const sidePanelOpen = selectedCode != null || selectedComplexId != null || myPageOpen;
  const legendCompact =
    (narrow && (sidePanelOpen || (chatOpen && chatSide === "right"))) ||
    (chatOpen && chatSide === "left");
  // 범례 높이를 재서 예산 패널이 그만큼 짧아지게(같은 왼쪽 자리라 겹치지 않게): 지도 바깥 상자의 CSS 변수로
  const legendBoxRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  // 범례 자리 정하기(한 곳): 높이는 예산 패널이 쓰고(--hm-legend-h), 좁은 창에서 아래 단추 줄과 가로로 겹치면
  // 단추 줄 위로 올린다(--hm-legend-lift, lib/dockLayout). 범례·단추 줄·창 크기가 바뀔 때마다 다시 잰다
  useEffect(() => {
    const el = legendBoxRef.current;
    const dock = dockRef.current;
    const host = el?.parentElement;
    if (!el || !dock || !host) return;
    let lift = 0;
    const measure = () => {
      const l = el.getBoundingClientRect();
      const d = dock.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      const visible = d.width > 0 && l.width > 0; // 숨겨진 쪽이 있으면 겹칠 일 없음
      // 범례의 세로 자리는 움직이는 중일 수 있어(올라가는 중·펼쳐지는 중) 재지 않는다. 움직이지 않는 지도 틀 아래에서
      // 정해진 거리(LEGEND_BOTTOM_PX)로 "올리기 전" 아래 끝을 계산한다 — 움직이는 중에 재서 계속 더 올라가던 문제(2026-11-26)
      const bottom = h.bottom - LEGEND_BOTTOM_PX;
      // 단추 하나하나의 자리(겹치는 것만 본다). 칸 안에 실제 그림 표시(data-dock-body)가 있으면 그 크기로
      // (재리 칸은 깨어 있을 때 키라, 누워 자는 재리 위의 빈 자리까지 피하던 문제). 숨겨진 단추(폭 0)는 뺀다
      const items = [...dock.children]
        .map((c) => (c.querySelector("[data-dock-body]") ?? c).getBoundingClientRect())
        .filter((r) => r.width > 0);
      const next = visible ? legendLift({ left: l.left, right: l.right, top: bottom - l.height, bottom }, items) : 0;
      if (next !== lift) {
        lift = next;
        host.style.setProperty("--hm-legend-lift", `${lift}px`);
      }
      host.style.setProperty("--hm-legend-h", `${el.offsetHeight + lift}px`);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(dock);
    ro.observe(host);
    measure();
    return () => ro.disconnect();
  }, []);
  // 예산 패널 밀어 넣음(접힘): 패널과 범례가 함께 본다(휴대폰 폭은 접혀 있을 때만 범례가 보임). 살 수 있는 곳을 나가면 처음처럼 펼침
  const [budgetCollapsed, setBudgetCollapsed] = useState(false);
  if (mode !== "budget" && budgetCollapsed) setBudgetCollapsed(false);
  // 범례 접힘: 사용자가 접은 것은 지키고, 겹쳐서 저절로 접은 것만 겹침이 풀리면 되돌린다(lib/autoCollapse, 2026-11-26)
  const [legendFold, setLegendFold] = useState<CollapseState>(INITIAL_COLLAPSE);
  const [foldCompact, setFoldCompact] = useState(false);
  if (foldCompact !== legendCompact) {
    setFoldCompact(legendCompact);
    setLegendFold((f) => onCompactChange(f, legendCompact));
  }
  const legendProps = {
    collapsed: legendFold.collapsed,
    onCollapsedChange: (c: boolean) => setLegendFold(onUserToggle(c)),
  };
  // 나침반처럼 지도 인스턴스가 필요한 작은 부품에 넘긴다(ref를 화면 그리는 중에 읽지 않게 상태로 보관)
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
  // 3D 화면(단지 단계)에서 지금 화면 안 가장 비싼 단지: 황금 알약(PriciestPill)과 지도 알약 숨김(effect 10)이 함께 쓴다
  const priciest = usePriciestPick(mapInstance);
  const priciestId = priciest?.id ?? null;
  // 지하철·3D 건물은 항상 켜짐(사용자 결정, 2026-11-19). 사용자가 바꿀 수 있는 것은 시세 색 진하기뿐
  // 지도 색은 처음엔 기본값으로 그리고(서버·브라우저 첫 화면이 같아야 함), 화면이 뜬 뒤 저장해 둔 선택을 불러온다
  const [view, setView] = useState<MapView>(INITIAL_VIEW);
  // 재개발 구역 표시를 끄면 열린 구역 카드도 닫는다(가리기만 하면 다시 켤 때 옛 카드가 되살아남)
  if (!view.redevelopment && redevZone) setRedevZone(null);
  // 살 수 있는 곳·지도 설정은 로그인(첫 동의까지)한 사용자만(사용자 결정 2026-11-24). 로그아웃이면 기본 지도로 되돌린다
  const me = useMe();
  const loggedIn = isReady(me);
  if (myPageOpen && !loggedIn) setMyPageOpen(false); // 로그아웃하면 닫는다
  // 의견과 함께 보낼 "보던 화면"(운영자가 어느 화면 이야기인지 알게). 개인 입력값은 넣지 않는다
  const feedbackPage = [
    mode === "budget" ? "살 수 있는 곳" : "시세",
    housingType,
    selectedComplexId != null ? `단지 #${selectedComplexId}` : selectedName ? `지역: ${selectedName}` : "지도",
  ].join(" · ");
  const loggedOutRef = useRef(false); // 로그인 확인이 끝났고 로그아웃 상태(복원 시 확인용)
  useEffect(() => {
    loggedOutRef.current = me !== undefined && !loggedIn;
  }, [me, loggedIn]);
  const [loginFor, setLoginFor] = useState<string | null>(null);
  // 팝업으로 로그인을 마치면 띄워 둔 로그인 안내 카드를 닫는다
  useEffect(() => {
    if (!loggedIn || !loginFor) return;
    const t = window.setTimeout(() => setLoginFor(null), 0);
    return () => window.clearTimeout(t);
  }, [loggedIn, loginFor]);
  useEffect(() => {
    if (me === undefined) return; // 확인 중
    const t = window.setTimeout(() => {
      if (loggedIn) {
        // 저장해 둔 지도 테마(시세·살 수 있는 곳 따로)·커서 크기(이 브라우저에만 기억)
        const savedTheme = loadTheme("price");
        const savedBudgetTheme = loadTheme("budget");
        const savedCursor = loadCursorScale();
        setView((v) =>
          sameTheme(v.theme, savedTheme) && sameTheme(v.budgetTheme, savedBudgetTheme) && v.cursorScale === savedCursor
            ? v
            : { ...v, theme: savedTheme, budgetTheme: savedBudgetTheme, cursorScale: savedCursor },
        );
      } else {
        setView(INITIAL_VIEW);
        setMode("price");
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [me, loggedIn]);
  // 칠할 7단계 색은 테마에서 한 곳(lib/mapTheme themeRamp)으로 만든다
  const ramp = useMemo(() => themeRamp(view.theme), [view.theme]);
  const rampRef = useRef<readonly string[]>(ramp);
  // 살 수 있는 곳 4단계 색(테마가 따로, 사용자 결정 2026-11-27)
  const budgetRamp = useMemo(() => themeRamp(view.budgetTheme), [view.budgetTheme]);
  const budgetStepColors = useMemo(() => budgetSteps(view.budgetTheme), [view.budgetTheme]);
  // 색 구분 돕기(사이트 전체, 켬/끔은 lib/colorAssist가 가진다): 지도는 레이어 paint만 바꾼다(타일을 다시 받지 않음)
  const colorAssist = useColorAssist();
  const colorAssistRef = useRef(colorAssist);
  // 선택 테두리 색은 지금 보는 모드의 지도 색에 맞춘다(파랑 계열이면 오렌지). 색 구분 돕기면 검정 한 가지
  const selColor = themeSelectionColor(mode === "budget" ? budgetRamp : ramp, colorAssist);
  const selColorRef = useRef(selColor);
  // 선택 테두리의 지금 프레임을 다시 칠하기(색 구분 돕기를 바꿀 때 빛 ↔ 흰 테두리 투명도를 바로 맞춤, effect 4가 넣는다)
  const selRepaintRef = useRef<() => void>(() => {});
  useEffect(() => {
    rampRef.current = ramp;
  }, [ramp]);

  // ── 지역 색칠 데이터(2026-11-26 번쩍임 정리) ─────────────────────────────
  // 조건(유형, 예산 입력)이 정해지면 세 단계를 한꺼번에 받아 둔다(lib/useLevelData). 확대 단계 경계를 넘는 순간
  // 새 단계 색이 이미 있어서, 받는 동안 지도 원본이 비쳤다가 번쩍 칠해지는 일이 없다.
  const priceData = useLevelData<MapStats>(
    mapReady ? housingType : null,
    (lv, signal) => fetchMapStats({ level: lv, type: housingType }, { signal }),
    "시세를 불러오지 못했습니다",
  );
  const stats = priceData.data[level] ?? null;
  const error = priceData.error;
  // 범례·색이 쓰는 경계값: 이 단계에서 잰 "보이는 지역" 경계, 아직 못 쟀으면 전국 경계
  const scaleFor = useCallback(
    (lv: RegionLevel): Scale | null => {
      const s = priceData.data[lv];
      if (!s) return null;
      const v = viewScales[lv];
      return v && v.stats === s ? v.scale : { breaks: s.breaks, scope: "nation" };
    },
    [priceData.data, viewScales],
  );
  const scale = scaleFor(level);
  const priceExprs = useMemo(() => {
    const out: ExprCache = {};
    for (const lv of LEVELS) {
      const s = priceData.data[lv];
      const sc = scaleFor(lv);
      if (s && sc) out[lv] = buildFillColorExpression(s.items, sc.breaks, ramp);
    }
    return out;
  }, [priceData.data, scaleFor, ramp]);
  // 살 수 있는 곳: 지역마다 최근 거래 중 내 최대 집값 이하 비율(서버 집계). 시세와 같은 방식으로 세 단계를 미리 받는다
  const budgetKey = mapReady && mode === "budget" && affordability ? JSON.stringify([housingType, affordability]) : null;
  const budgetData = useLevelData<AffordableStats>(
    budgetKey,
    (lv, signal) =>
      fetchAffordable(affordableUrl({ level: lv, type: housingType, ...(affordability as Affordability) }), { signal }),
    "살 수 있는 곳을 계산하지 못했습니다",
  );
  const budgetByLevel = useMemo(() => {
    const out: ByLevel<ReturnType<typeof buildShareExpression>> = {};
    for (const lv of LEVELS) {
      const a = budgetData.data[lv];
      if (a) out[lv] = buildShareExpression(a, budgetStepColors, colorAssist);
    }
    return out;
  }, [budgetData.data, budgetStepColors, colorAssist]);
  const budgetColoring = budgetByLevel[level] ?? null;
  // 칩 조합이 같으면 같은 문자열 → 지도 범위가 그대로면 다시 받지 않는다
  const facilityKinds = enabledKinds(view.facilities).join(",");

  // 1) 지도 만들기: 배경 지도 + 행정구역 타일 + 단계별 색칠 레이어
  useEffect(() => {
    if (!containerRef.current) return;
    initMapLibre();

    // 새로고침이면 이 탭에서 보던 화면 그대로(sessionStorage)
    const saved = loadSavedView();
    const map = new MapLibreMap({
      container: containerRef.current,
      style: BASEMAP_URL,
      center: saved?.center ?? KOREA_INITIAL_VIEW.center,
      zoom: saved?.zoom ?? KOREA_INITIAL_VIEW.zoom,
      bearing: saved?.bearing ?? 0,
      pitch: saved?.pitch ?? 0,
      maxBounds: KOREA_MAX_BOUNDS,
      // 마우스 움직임 곡선(lib/motion.ts MOUSE_MOTION): 끌다 놓으면 감속하며 멈춤, 더블클릭 확대는 아래에서 직접
      dragPan: MOUSE_MOTION.dragPan,
      doubleClickZoom: false,
      // 출처 표시(ⓘ): 늘 접힌 단추로 두고 눌러야 펼친다(사용자 의견 2026-11-26: 큰 화면에서 펼쳐진 채 아래 단추에 깔림).
      // 모양은 사이트 유리 테마로(globals.css .maplibregl-ctrl-attrib)
      attributionControl: { compact: true },
    });
    map.once("load", () => {
      // MapLibre는 큰 화면에서 접는 출처 표시도 처음엔 펼쳐 둔다 → 처음부터 접힌 상태로
      containerRef.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      // 출처 사이 구분선 " | "를 파란색으로(globals.css .hm-attrib-sep). 레이어가 바뀌면 MapLibre가 글을 다시 쓰므로 그때마다
      const inner = containerRef.current?.querySelector(".maplibregl-ctrl-attrib-inner");
      if (!inner) return;
      const paint = () => {
        for (const node of Array.from(inner.childNodes)) {
          if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.includes("|")) continue;
          const frag = document.createDocumentFragment();
          node.textContent.split("|").forEach((part, i) => {
            if (i > 0) {
              const sep = document.createElement("span");
              sep.className = "hm-attrib-sep";
              sep.textContent = "|";
              frag.append(sep);
            }
            if (part.trim()) frag.append(part.trim());
          });
          node.replaceWith(frag);
        }
      };
      paint();
      new MutationObserver(paint).observe(inner, { childList: true });
    });
    map.scrollZoom.setWheelZoomRate(MOUSE_MOTION.wheelZoomRate);
    if (saved) {
      map.once("load", () => setLevel(levelForZoom(map.getZoom())));
      // 고른 지역·모드·주택 유형도 되살린다(살 수 있는 곳은 로그인 확인 뒤 아니면 시세로 돌아간다)
      window.setTimeout(() => {
        setHousingType(saved.housingType);
        // 이미 로그아웃으로 확인됐으면 살 수 있는 곳은 복원하지 않는다(로그인 확인과의 순서 경합 방지)
        setMode(saved.mode === "budget" && loggedOutRef.current ? "price" : saved.mode);
        if (saved.code) {
          selectRegion(saved.code, saved.name);
        }
      }, 0);
    }
    // 더블클릭: 누른 곳을 중심으로 한 단계 확대(Shift면 축소), 가속 후 감속
    // 더블클릭: 지역 위면 그 지역이 화면에 꽉 차게(이전 화면은 기록), 아니면 누른 곳 중심으로 한 단계 확대(Shift면 축소)
    map.on("dblclick", (e) => {
      e.preventDefault();
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const fills = LEVELS.map((lv) => `hm-fill-${lv}`).filter((id) => map.getLayer(id));
      const code = e.originalEvent.shiftKey ? undefined : map.queryRenderedFeatures(e.point, { layers: fills })[0]?.properties.code;
      if (code) {
        fitRegionRef.current(String(code));
        return;
      }
      const zoom = map.getZoom() + (e.originalEvent.shiftKey ? -1 : 1);
      // 같은 순간에 지도의 마우스 처리기가 진행 중인 카메라 움직임을 멈추므로, 다음 화면 갱신에서 시작한다(측정으로 확인)
      requestAnimationFrame(() =>
        map.easeTo({ zoom, around: e.lngLat, duration: reduce ? 0 : MOUSE_MOTION.doubleClickMs, easing: easeInOutCubic }),
      );
    });
    // 3D 하이브리드: 카메라가 움직이는 매 프레임에 확대 단계로 기울기를 정한다(확대 → 비스듬히, 축소 → 내려다봄)
    map.setTransformCameraUpdate((next) => ({
      pitch: pitchForZoom(next.zoom, next.pitch),
    }));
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
      // 무늬 이미지("데이터 부족" 빗금, 색 구분 돕기 무늬)
      for (const id of MAP_IMAGES.keys()) addMapImage(map, id);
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
            paint: { "fill-pattern": NO_DATA_IMAGE },
          },
          firstLabel,
        );
        // 색 구분 돕기: 살 수 있는 곳 "예산 안 거래 없음" 지역 위 회색 점무늬(옅은 바탕은 아래 색칠 레이어가 칠함).
        // 지역은 effect 9-1이, 보이기(투명도)는 effect 6이 정한다
        map.addLayer(
          {
            ...common,
            id: `hm-over-${lv}`,
            type: "fill",
            filter: ["all", ["==", ["get", "level"], lv], ["in", ["get", "code"], ["literal", []]]] as unknown as never,
            paint: { "fill-pattern": patternImageId(OVER_BUDGET_PATTERN), "fill-opacity": 0 },
          },
          firstLabel,
        );
        map.addLayer(
          {
            ...common,
            id: `hm-line-${lv}`,
            type: "line",
            paint: { "line-color": "#ffffff", "line-width": BOUNDARY_WIDTH[lv], "line-opacity": 1 },
          },
          firstLabel,
        );
        // 선택한 지역 안쪽 글래스(반투명 흰 막). 투명도는 테두리 움직임에 맞춰 effect 4에서 바뀐다
        map.addLayer(
          {
            ...common,
            id: `hm-selected-frost-${lv}`,
            type: "fill",
            filter: ["==", ["get", "code"], ""] as unknown as never,
            paint: { "fill-color": SELECTION_FROST, "fill-opacity": 0 },
          },
          firstLabel,
        );
        // 선택한 지역 테두리: 바깥쪽 은은한 빛 + 파란 선(처음에는 아무 지역도 고르지 않는 조건). 움직임은 effect 4
        map.addLayer(
          {
            ...common,
            id: `hm-selected-glow-${lv}`,
            type: "line",
            filter: ["==", ["get", "code"], ""] as unknown as never,
            paint: {
              ...(selectionGlowPaint(false, SELECTION_COLOR) as object),
              "line-opacity": 0,
              "line-offset": selectionOffset() as never,
            },
          },
          firstLabel,
        );
        map.addLayer(
          {
            ...common,
            id: `hm-selected-${lv}`,
            type: "line",
            filter: ["==", ["get", "code"], ""] as unknown as never,
            paint: {
              "line-color": SELECTION_COLOR,
              "line-width": selectionWidth(1) as never,
              "line-offset": selectionOffset() as never,
            },
          },
          firstLabel,
        );
        map.on("click", `hm-fill-${lv}`, (e: MapLayerMouseEvent) => {
          // 단지 마커를 누른 경우에는 그 아래 동네 클릭을 무시한다(마커 클릭이 처리한다)
          if (map.queryRenderedFeatures(e.point, { layers: COMPLEX_CLICK_LAYERS }).length > 0) return;
          // 정비구역을 누른 경우에는 구역 카드만(그 아래 동네 선택은 하지 않는다)
          if (map.getLayer("hm-redev-fill") && map.queryRenderedFeatures(e.point, { layers: ["hm-redev-fill"] }).length > 0) return;
          const f = e.features?.[0];
          if (f) {
            setSelectedComplexId(null);
            selectRegion(String(f.properties.code), f.properties.name ? String(f.properties.name) : null);
          }
        });
      }
      // 단지 마커: 화면 범위의 단지를 API에서 받아 채운다(아래 effect 3)
      map.addSource("complexes", { type: "geojson", data: EMPTY_FC });
      // 흰 알약(평당가) + 점. 알약이 겹쳐 숨겨져도 점은 남고, 점 주변을 넓게 눌러도 고른다(lib/complexMarkers.ts)
      for (const [id, style] of Object.entries(PILL_STYLES)) {
        if (map.hasImage(id)) continue;
        const pill = drawPill(style);
        map.addImage(id, pill.data, pill.options);
      }
      map.addLayer({
        id: "hm-complex-hit",
        type: "circle",
        source: "complexes",
        minzoom: MARKER_MIN_ZOOM,
        paint: {
          "circle-radius": COMPLEX_HIT_RADIUS,
          "circle-color": "#000000",
          "circle-opacity": 0.01,
          // 기울인 화면에서도 먼 곳 단지까지 화면 기준 14px(기본값 map이면 먼 곳은 9px까지 줄어듦, 측정)
          "circle-pitch-scale": "viewport",
        },
      });
      map.addLayer({
        id: "hm-complex-circles",
        type: "circle",
        source: "complexes",
        minzoom: MARKER_MIN_ZOOM,
        paint: {
          "circle-radius": 4,
          "circle-color": "#1d1d1f",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
          "circle-pitch-scale": "viewport",
        },
      });
      // 지역 이름(사용자 요청 2026-11-26): 지역마다 가장 넓은 자리 한 곳에 이름 하나. 단계마다 보이는 확대 범위를
      // 지도 색칠 단계와 맞춘다(시·도 4~7: "전북특별자치도", 시·군·구 7~10: "구리시", 동 12~16: "서초구 잠원동").
      // 단계 경계에서는 흐려지며 바뀌고, 겹치면 지도가 덜 중요한 이름을 뺀다. 지도 색 위에서도 읽히게 흰 테두리
      map.addSource("region-labels", { type: "vector", url: `pmtiles://${window.location.origin}${LABELS_TILES_PATH}` });
      for (const lab of REGION_LABELS) {
        map.addLayer({
          id: `hm-label-${lab.level}`,
          type: "symbol",
          source: "region-labels",
          "source-layer": "labels",
          filter: ["==", ["get", "level"], lab.level] as unknown as never,
          minzoom: lab.from,
          maxzoom: lab.to,
          layout: {
            "text-field": ["get", "label"],
            "text-font": ["Noto Sans Bold"],
            "text-size": ["interpolate", ["linear"], ["zoom"], lab.from, lab.size[0], lab.to, lab.size[1]] as unknown as number,
            "text-padding": 6,
          },
          paint: {
            "text-color": "#3a3a3c",
            "text-halo-color": "rgba(255,255,255,0.92)",
            "text-halo-width": 1.6,
            "text-opacity": ["interpolate", ["linear"], ["zoom"], lab.from, 0, lab.from + 0.4, 1, lab.to - 0.4, 1, lab.to, 0] as unknown as number,
          },
        });
      }
      map.addLayer({
        id: "hm-complex-labels",
        type: "symbol",
        source: "complexes",
        minzoom: MARKER_MIN_ZOOM,
        layout: {
          "text-field": pillTextExpression() as never,
          "text-font": ["Noto Sans Bold"], // 배경 지도가 제공하는 글꼴. 한글도 그려진다
          // 크기·자리는 황금 알약(PriciestPill)과 함께 쓰는 값(lib/complexMarkers)
          "text-size": PILL_TEXT_SIZE,
          "text-line-height": PILL_LINE_HEIGHT,
          "text-anchor": "bottom",
          "text-offset": [0, -PILL_TEXT_OFFSET_EM], // 점 바로 위
          "icon-image": PILL_IMAGE,
          // 알약은 글자 상자 + 여백(위·오른쪽·아래·왼쪽 px)에 맞춰 늘어난다. 따로 옮기면 글자와 어긋나므로 offset 없음
          "icon-text-fit": "both",
          "icon-text-fit-padding": PILL_PADDING,
          "symbol-sort-key": ["-", 0, ["coalesce", ["get", "n"], 0]], // 겹치면 거래가 많은 단지를 먼저
        },
        paint: { "text-color": "#1d1d1f" },
      });
      // 생활 시설(학교·병원·마트): 색 동그라미 + 한 글자. 이름은 많이 확대했을 때만(아래 effect 7)
      map.addSource("facilities", { type: "geojson", data: EMPTY_FC });
      // 아이콘 이미지(학사모·십자·쇼핑카트)를 등록하고, 종류에 맞는 이미지를 고른다
      for (const kind of FACILITY_KINDS) {
        if (!map.hasImage(facilityImageId(kind))) map.addImage(facilityImageId(kind), drawFacilityIcon(kind), { pixelRatio: 2 });
      }
      map.addLayer({
        id: "hm-facility-icons",
        type: "symbol",
        source: "facilities",
        minzoom: MARKER_MIN_ZOOM,
        layout: {
          "icon-image": iconImageExpression() as never,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });
      map.addLayer({
        id: "hm-facility-labels",
        type: "symbol",
        source: "facilities",
        minzoom: 15,
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "text-offset": [0, 1.3],
          "text-anchor": "top",
          "text-optional": true,
        },
        paint: { "text-color": "#262626", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });
      // 선택 테두리가 경계를 따라 그려지는 선(경계선 API로 채움). line-progress를 쓰려면 lineMetrics가 필요하다
      // 대출 규제지역: 합친 바깥 경계를 흰 테두리 위 점선으로(아래 effect 11이 데이터를 채운다). 모양은 lib/mapStyle regulatedPaint
      // (평소 보라, 색 구분 돕기면 굵은 검정 — effect 12-1이 바꾼다)
      map.addSource("regulated", { type: "geojson", data: EMPTY_FC });
      const regPaint = regulatedPaint(false);
      map.addLayer({
        id: "hm-regulated-casing",
        type: "line",
        source: "regulated",
        layout: { "line-join": "round" },
        paint: regPaint.casing as never,
      });
      map.addLayer({
        id: "hm-regulated-line",
        type: "line",
        source: "regulated",
        layout: { "line-join": "round" },
        paint: regPaint.line as never,
      });
      map.addSource("selection-outline", { type: "geojson", data: EMPTY_FC, lineMetrics: true });
      // 선택 테두리(바깥 경계 데이터로 그림: 섬마다·잔 굴곡마다 선이 그어지지 않게). 빛 → 선 → 그려지는 선 순서
      map.addLayer({
        id: "hm-selection-glow",
        type: "line",
        source: "selection-outline",
        layout: { "line-join": "round" },
        paint: {
          ...(selectionGlowPaint(false, SELECTION_COLOR) as object),
          "line-opacity": 0,
          "line-offset": selectionOffset() as never,
        },
      });
      map.addLayer({
        id: "hm-selection-line",
        type: "line",
        source: "selection-outline",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": SELECTION_COLOR,
          "line-width": selectionWidth(0) as never,
          "line-offset": selectionOffset() as never,
        },
      });
      map.addLayer({
        id: "hm-selection-trace",
        type: "line",
        source: "selection-outline",
        layout: { "line-cap": "round", "line-join": "round", visibility: "none" },
        paint: {
          "line-width": selectionWidth(1) as never,
          "line-gradient": traceGradient(0) as never,
          "line-offset": selectionOffset() as never,
        },
      });
      // 섬 이름(독도): 배경 지도에는 축소 화면에서 이름이 없어 직접 붙인다
      map.addSource("islands", { type: "geojson", data: ISLAND_LABELS });
      map.addLayer({
        id: "hm-island-labels",
        type: "symbol",
        source: "islands",
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Bold"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 5, 12, 10, 15] as never,
          "text-allow-overlap": true,
        },
        paint: { "text-color": "#1f2937", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
      });
      // 지하철·광역철도 노선: 호선별 공식 색(OpenStreetMap 노선 정보, scripts/build-tiles.sh 4단계).
      // 배경 지도에는 노선 색이 없어 따로 만든 타일을 쓴다. 흰 테두리를 먼저 깔아 시세 색 위에서도 또렷하게 보이게 한다.
      // 재개발·재건축 등 정비구역(처음엔 숨김, 지도 설정에서 켬). 서울은 단계별 색, 서울 밖은 한 색. 면 + 테두리
      map.addSource("redevelopment", {
        type: "vector",
        url: `pmtiles://${window.location.origin}${REDEVELOPMENT_TILES_PATH}`,
        attribution: "서울특별시 도시계획사업(서울플랜+) · 국토교통부 연속주제도",
      });
      // 면(평소) → 면(색 구분 돕기: 도형마다 바탕색 + 무늬 한 장) → 테두리 → 번호(색 구분 돕기).
      // 모양은 lib/mapStyle redevPaint, 켜고 끌 때 effect 15-1이 두 면의 투명도·테두리 paint만 바꾼다
      const zones = { source: "redevelopment", "source-layer": "zones", minzoom: 10 } as const;
      const rp = redevPaint(false);
      map.addLayer({
        ...zones,
        id: REDEV_LAYER_ID.fill,
        type: "fill",
        layout: { visibility: "none" },
        paint: { ...(rp.fill as object), "fill-color": redevColorExpression() as never },
      });
      map.addLayer({
        ...zones,
        id: REDEV_LAYER_ID.assist,
        type: "fill",
        // 거의 불투명하게 칠하므로 겹친 구역은 작은 것이 위에(큰 구역 안의 작은 구역이 가려지지 않게)
        layout: { visibility: "none", "fill-sort-key": ["-", 0, ["to-number", ["get", "area_m2"], 0]] as never },
        paint: { ...(rp.assist as object), "fill-pattern": redevAssistImageExpression() as never },
      });
      map.addLayer({ ...zones, id: REDEV_LAYER_ID.line, type: "line", layout: { visibility: "none", "line-join": "round" }, paint: rp.line as never });
      // 단계 번호 1~4(색 구분 돕기를 켰을 때만 보인다, effect 15). 다른 이름을 가리지 않게 자리 다툼에서 빠진다
      map.addLayer({
        id: REDEV_NUMBER_LAYER,
        type: "symbol",
        source: "redevelopment",
        "source-layer": "zones",
        minzoom: 12,
        filter: ["in", ["get", "stage_group"], ["literal", REDEV_STAGES.map((st) => st.key)]] as never,
        layout: {
          visibility: "none",
          "text-field": redevNumberExpression() as never,
          "text-font": ["Noto Sans Bold"],
          "text-size": 12,
          "text-ignore-placement": true,
        },
        paint: { "text-color": ASSIST_INK, "text-halo-color": ASSIST_CASING, "text-halo-width": 2 },
      });
      map.on("click", "hm-redev-fill", (e: MapLayerMouseEvent) => {
        const p = e.features?.[0]?.properties;
        if (p) setRedevZone({ ...(p as unknown as RedevZone), area_m2: Number(p.area_m2) });
      });
      map.addSource("subway", {
        type: "vector",
        url: `pmtiles://${window.location.origin}${SUBWAY_TILES_PATH}`,
        attribution: "© OpenStreetMap 노선",
      });
      const subwayWidth = subwayWidthExpr();
      // 테두리는 노선보다 양쪽 1px씩 굵게(zoom 식은 interpolate 맨 바깥에만 쓸 수 있어 따로 정의)
      const subwayCasingWidth = subwayCasingWidthExpr();
      map.addLayer(
        {
          id: "hm-subway-casing",
          type: "line",
          source: "subway",
          "source-layer": "subway",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": "#ffffff", "line-width": subwayCasingWidth as unknown as number, "line-opacity": 0.9 },
        },
        firstLabel,
      );
      map.addLayer(
        {
          id: "hm-subway",
          type: "line",
          source: "subway",
          "source-layer": "subway",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": SUBWAY_COLOR as never, "line-width": subwayWidth as unknown as number },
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
        paint: { "circle-radius": 4, "circle-color": "#ffffff", "circle-stroke-color": "#262626", "circle-stroke-width": 2 },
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
        paint: { "text-color": "#171717", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });
      // 배경 지도의 시설 아이콘을 숨긴다(없는 레이어는 건너뜀: 배경 지도 스타일이 바뀌어도 오류 없이)
      for (const id of HIDDEN_BASEMAP_LAYERS) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
      }
      // 배경 지도의 도시·읍·마을 이름은 우리 시·군·구 이름이 끝나는 확대부터(lib/mapStyle)
      for (const id of BASEMAP_PLACE_LABELS) {
        if (map.getLayer(id)) map.setLayerZoomRange(id, BASEMAP_PLACE_LABEL_MINZOOM, 24);
      }
      // 에메랄드빛 바다(물 색만 바꿈)
      if (!map.hasImage(SEA_PATTERN_ID)) map.addImage(SEA_PATTERN_ID, seaPattern());
      for (const id of WATER_FILL_LAYERS) {
        if (!map.getLayer(id)) continue;
        map.setPaintProperty(id, "fill-color", SEA_COLOR);
        map.setPaintProperty(id, "fill-pattern", SEA_PATTERN_ID);
      }
      for (const id of WATER_LINE_LAYERS) if (map.getLayer(id)) map.setPaintProperty(id, "line-color", RIVER_COLOR);
      for (const id of WATER_LABEL_LAYERS) {
        if (!map.getLayer(id)) continue;
        map.setPaintProperty(id, "text-color", SEA_LABEL_COLOR);
        map.setPaintProperty(id, "text-halo-color", SEA_LABEL_HALO);
      }
      // 강·호수·바다를 지역 색 위로 올린다(사용자 의견 2026-11-26: 강·호수를 기준으로 위치를 찾는데 색칠에 가려 안 보임).
      // 순서: 지역 색·빗금 → 물(면·강 선) → 지역 경계선 → (그 위 기존 층들). 경계선이 강을 따라가도 끊기지 않게 경계선은 물 위로
      const order = map.getStyle().layers.map((l) => l.id);
      const afterRegions = order[Math.max(...LEVELS.map((lv) => order.indexOf(`hm-line-${lv}`))) + 1];
      for (const id of [...WATER_FILL_LAYERS, ...WATER_LINE_LAYERS]) if (map.getLayer(id)) map.moveLayer(id, afterRegions);
      for (const lv of LEVELS) map.moveLayer(`hm-line-${lv}`, afterRegions);
      // 선택 테두리를 "노선 흰 테두리"와 "노선 색 선" 사이로 옮긴다: 겹치는 곳에서 노선 바깥으로 파란 선이 보인다
      // 선택 테두리는 지하철 노선 위에(노선에 가려진다는 지적, 2026-11-23). 역 점·이름만 그 위에 둔다
      for (const lv of LEVELS) {
        map.moveLayer(`hm-selected-glow-${lv}`, "hm-station-dots");
        map.moveLayer(`hm-selected-${lv}`, "hm-station-dots");
      }
      // 규제지역 선은 노선 아래, 선택 테두리 아래(선택 테두리가 위에 오게 먼저 옮긴다)
      map.moveLayer("hm-regulated-casing", "hm-station-dots");
      map.moveLayer("hm-regulated-line", "hm-station-dots");
      map.moveLayer("hm-selection-glow", "hm-station-dots");
      map.moveLayer("hm-selection-line", "hm-station-dots");
      map.moveLayer("hm-selection-trace", "hm-station-dots");
      // 단지 마커는 다른 모든 것 위에(3D 건물·노선·시설 아이콘에 가리지 않게)
      for (const id of ["hm-complex-hit", "hm-complex-circles", "hm-complex-labels"]) map.moveLayer(id);
      for (const layer of COMPLEX_CLICK_LAYERS) {
        map.on("click", layer, (e: MapLayerMouseEvent) => {
          const id = e.features?.[0]?.properties.id;
          if (id != null) setSelectedComplexId(Number(id));
        });
      }
      // 집 배지 커서는 매물 알약 위에서만(사용자 요청 2026-11-24). 레이어마다 들어가고 나갈 때 바꾸면
      // 겹친 지역 면에서 나가는 신호가 알약 위에서 커서를 지우는 일이 있어서, 마우스 자리에 알약이 있는지 매번 본다
      let overComplex = false;
      map.on("mousemove", (e: MapMouseEvent) => {
        const layers = COMPLEX_CLICK_LAYERS.filter((id) => map.getLayer(id));
        const hit = layers.length > 0 && map.queryRenderedFeatures(e.point, { layers }).length > 0;
        if (hit === overComplex) return;
        overComplex = hit;
        map.getCanvas().style.cursor = hit ? MAP_POINTER_CURSOR : "";
      });
      map.on("mouseout", () => {
        overComplex = false;
        map.getCanvas().style.cursor = "";
      });
      setMapInstance(map);
      setMapReady(true);
    });

    const onZoom = () => setLevel(levelForZoom(map.getZoom()));
    // 확대 단계(단지·3D 여부)는 움직이는 중에도 바로(미니맵이 14를 넘는 순간 뜨게). 같은 단계면 React가 다시 그리지 않는다
    const onStage = () => setZoomStage(stageAt(map.getZoom()).key);
    map.on("zoom", onStage);
    map.once("load", onStage);
    // 오른쪽 버튼을 제자리에서 눌렀다 떼기(끌면 3D 회전이므로 4px 넘게 움직였으면 무시):
    // 한 번 = 선택 해제, 두 번 = 이전 화면, 세 번 = 첫 화면. 몇 번인지 알려고 마지막 클릭 뒤 0.3초 기다렸다 처리한다
    let rightDown: { x: number; y: number } | null = null;
    let rightCount = 0;
    let rightTimer = 0;
    map.on("mousedown", (e) => {
      if (e.originalEvent.button === 2) rightDown = { x: e.point.x, y: e.point.y };
    });
    map.on("mouseup", (e) => {
      if (e.originalEvent.button !== 2 || !rightDown) return;
      const moved = Math.hypot(e.point.x - rightDown.x, e.point.y - rightDown.y);
      rightDown = null;
      if (moved > 4) return;
      rightCount += 1;
      window.clearTimeout(rightTimer);
      rightTimer = window.setTimeout(() => {
        const action = rightClickAction(rightCount);
        rightCount = 0;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const duration = reduce ? 0 : MOTION.moveMs;
        if (action === "deselect") {
          selectRegion(null);
          setSelectedComplexId(null);
        } else if (action === "back") {
          goBackRef.current(duration);
        } else {
          historyRef.current.clear();
          syncBack();
          selectRegion(null);
          setSelectedComplexId(null);
          resetCamera(map);
        }
      }, RIGHT_CLICK_WINDOW_MS);
    });
    map.on("zoomend", onZoom);
    map.on("styleimagemissing", (e: { id: string }) => addMapImage(map, e.id));

    // 컴포넌트가 화면에서 사라질 때 지도를 정리한다. 안 하면 WebGL 메모리가 계속 쌓인다.
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2) 빗금: 단계마다 대표값이 "없는" 지역(목록에 없거나 값이 null). 시세가 도착한 단계마다 한 번
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    for (const lv of LEVELS) {
      const s = priceData.data[lv];
      if (!s) continue;
      map.setFilter(`hm-nodata-${lv}`, [
        "all",
        ["==", ["get", "level"], lv],
        ["!", ["in", ["get", "code"], ["literal", valuedCodes(s.items)]]],
      ] as never);
    }
  }, [mapReady, priceData.data]);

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
        setTruncated((t) => ({ ...t, complexes: false }));
        return;
      }
      const b = map.getBounds();
      fetchComplexMarkers([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], housingType, { signal: controller.signal })
        .then((page) => {
          source?.setData(
            markersToGeoJSON(page.items, (m) => (m.median_per_m2 != null ? formatKrw(perPyeong(m.median_per_m2)) : null)),
          );
          setTruncated((t) => ({ ...t, complexes: page.truncated }));
        })
        .catch((e: unknown) => {
          // 마커는 보조 정보라 실패해도 지도는 그대로 쓴다. 다만 옛 위치의 마커가 남지 않게 비운다(시설과 같은 규칙)
          if (isAbort(e)) return;
          source?.setData(EMPTY_FC);
          setTruncated((t) => ({ ...t, complexes: false }));
        });
    };
    refresh();
    map.on("moveend", refresh);
    return () => {
      controller.abort();
      map.off("moveend", refresh);
    };
  }, [mapReady, housingType]);

  // 8) 색 기준(보이는 지역끼리)을 다시 잰다 — 지도가 1초 동안 가만히 있고 타일이 다 그려졌을 때만(사용자 결정 2026-11-26).
  //    멈출 때마다 바로 다시 나누면 확대·축소를 이어 할 때 색이 자꾸 바뀌며 반짝였다.
  //    처음 로딩(로딩 화면이 가리는 동안)만 기다리지 않는다. 칠하기는 아래 한 곳(9)이 한다.
  const scaleMeasured = !!stats && viewScales[level]?.stats === stats;
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !stats) return;
    const lv = stats.level;
    let timer = 0;
    const measure = () => {
      const layer = `hm-fill-${lv}`;
      if (!map.getLayer(layer) || !map.loaded() || map.isMoving()) return; // 덜 그려졌으면 다음 idle에서
      const visible = new Set(map.queryRenderedFeatures({ layers: [layer] }).map((f) => String(f.properties.code)));
      const next = viewBreaks(stats.items, visible, stats.breaks);
      setViewScales((prev) => {
        const old = prev[lv];
        if (old && old.stats === stats && old.scale.scope === next.scope && old.scale.breaks.join() === next.breaks.join())
          return prev; // 그대로면 다시 칠하지 않는다(다시 칠하면 또 idle → 무한 반복도 막음)
        return { ...prev, [lv]: { stats, scale: next } };
      });
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, firstPaint ? VIEW_SCALE_QUIET_MS : 0);
    };
    const cancel = () => window.clearTimeout(timer);
    map.on("idle", schedule);
    map.on("movestart", cancel);
    schedule();
    return () => {
      cancel();
      map.off("idle", schedule);
      map.off("movestart", cancel);
    };
  }, [mapReady, stats, firstPaint]);

  // 9) 칠하기: 지금 모드·단계별 색이 바뀔 때만(시세·예산·모드). 모든 단계 레이어를 한 번에(paintFills)
  useEffect(() => {
    paintModeRef.current = mode;
    priceExprRef.current = priceExprs;
    const budget: ExprCache = {};
    for (const lv of LEVELS) {
      const b = budgetByLevel[lv];
      if (b) budget[lv] = b.expression;
    }
    budgetExprRef.current = budget;
    if (mapReady) paintFills();
  }, [mode, mapReady, priceExprs, budgetByLevel, paintFills]);

  // 9-1) 살 수 있는 곳 "예산 안 거래 없음" 지역(색 구분 돕기 점무늬가 덮는 곳). 시세 모드면 비운다.
  //      보이기는 투명도(effect 6)라 색 구분 돕기를 켜고 꺼도 이 목록은 그대로다
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    for (const lv of LEVELS) {
      const codes = mode === "budget" ? (budgetByLevel[lv]?.overCodes ?? []) : [];
      map.setFilter(`hm-over-${lv}`, ["all", ["==", ["get", "level"], lv], ["in", ["get", "code"], ["literal", codes]]] as never);
    }
  }, [mode, mapReady, budgetByLevel]);

  // 7) 생활 시설: 켜진 칩이 있고 충분히 확대돼 있으면 화면 범위의 시설을 받는다(단지 마커와 같은 방식)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const kinds = facilityKinds ? (facilityKinds.split(",") as FacilityKind[]) : [];
    let controller = new AbortController();
    const refresh = () => {
      controller.abort();
      controller = new AbortController();
      const source = map.getSource("facilities") as { setData: (d: unknown) => void } | undefined;
      if (kinds.length === 0 || map.getZoom() < MARKER_MIN_ZOOM) {
        source?.setData(EMPTY_FC);
        setTruncated((t) => ({ ...t, facilities: false }));
        return;
      }
      const b = map.getBounds();
      fetchFacilityMarkers([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], kinds, { signal: controller.signal })
        .then((page) => {
          source?.setData(facilitiesToGeoJSON(page.items));
          setTruncated((t) => ({ ...t, facilities: page.truncated }));
        })
        .catch((e: unknown) => {
          // 지도를 계속 움직여 취소한 요청은 무시. 진짜 실패면 옛 위치의 마커가 남지 않게 비운다
          if (isAbort(e)) return;
          source?.setData(EMPTY_FC);
          setTruncated((t) => ({ ...t, facilities: false }));
        });
    };
    refresh();
    map.on("moveend", refresh);
    return () => {
      controller.abort();
      map.off("moveend", refresh);
    };
  }, [mapReady, facilityKinds]);

  // 9) 선택 테두리 색: 지도 색이 파랑 계열이면 오렌지로(묻히지 않게).
  //    색 구분 돕기면 검은 선 + 흰 테두리 한 모양(바깥 빛 레이어가 흰 테두리가 된다, lib/mapStyle selectionGlowPaint)
  useEffect(() => {
    selColorRef.current = selColor;
    colorAssistRef.current = colorAssist;
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const glow = selectionGlowPaint(colorAssist, selColor);
    for (const lv of LEVELS) {
      map.setPaintProperty(`hm-selected-${lv}`, "line-color", selColor);
      setPaint(map, `hm-selected-glow-${lv}`, glow);
    }
    map.setPaintProperty("hm-selection-line", "line-color", selColor);
    setPaint(map, "hm-selection-glow", glow);
    selRepaintRef.current(); // 빛 ↔ 흰 테두리 투명도를 지금 프레임으로 다시
  }, [mapReady, selColor, colorAssist]);

  // 10) 고른 단지는 파란 알약 + 흰 글자, 다른 알약보다 위에.
  //     화면에서 가장 비싼 단지는 그 자리에 황금 알약(HTML, PriciestPill)이 얹히므로 지도 알약은 투명하게 둔다(겹쳐 두 개로
  //     보이지 않게). 빼지 않고 자리는 남겨 고른 단지 다음으로 먼저 놓아서, 다른 알약이 황금 알약 밑으로 겹쳐 들어오지 않는다
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const sel = ["==", ["get", "id"], selectedComplexId ?? -1];
    const gold = ["==", ["get", "id"], priciestId ?? -1];
    map.setLayoutProperty("hm-complex-labels", "icon-image", ["case", sel, PILL_IMAGE_SELECTED, PILL_IMAGE] as never);
    map.setPaintProperty("hm-complex-labels", "text-color", ["case", sel, "#ffffff", "#1d1d1f"] as never);
    map.setLayoutProperty(
      "hm-complex-labels",
      "symbol-sort-key",
      ["case", sel, -1e9, gold, -1e9 + 1, ["-", 0, ["coalesce", ["get", "n"], 0]]] as never,
    );
    map.setPaintProperty("hm-complex-labels", "icon-opacity", ["case", gold, 0, 1] as never);
    map.setPaintProperty("hm-complex-labels", "text-opacity", ["case", gold, 0, 1] as never);
    map.setPaintProperty("hm-complex-circles", "circle-color", ["case", sel, SELECTION_COLOR, "#1d1d1f"] as never);
  }, [mapReady, selectedComplexId, priciestId]);

  // 11) 대출 규제지역: 한 번 받아 지도에 그린다(서버가 하루 단위로 저장해 둔 값)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const controller = new AbortController();
    fetchRegulatedAreas({ signal: controller.signal })
      .then((r) => {
        setRegulated(r);
        const src = map.getSource("regulated") as { setData: (d: unknown) => void } | undefined;
        if (r.outline) src?.setData({ type: "Feature", geometry: r.outline, properties: {} });
      })
      .catch(() => undefined); // 보조 정보라 실패해도 지도는 그대로
    return () => controller.abort();
  }, [mapReady]);

  // 12-1) 색 구분 돕기: 규제지역 선 모양(보라 점선 ↔ 흰 테두리 두른 굵은 검은 점선)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const rp = regulatedPaint(colorAssist);
    setPaint(map, "hm-regulated-casing", rp.casing);
    setPaint(map, "hm-regulated-line", rp.line);
  }, [mapReady, colorAssist]);

  // 12) 지도 설정의 "대출 규제지역" 켜기·끄기
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    for (const id of ["hm-regulated-casing", "hm-regulated-line"]) {
      map.setLayoutProperty(id, "visibility", view.regulated ? "visible" : "none");
    }
  }, [mapReady, view.regulated]);

  // 15) 지도 설정의 "재개발·재건축 구역" 켜기·끄기. 끄면 열린 구역 카드도 닫는다.
  //     번호는 색 구분 돕기를 켰을 때만(숨긴 글자도 자리 다툼에 끼므로 투명이 아니라 숨김)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const show = (id: string, on: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    };
    for (const id of Object.values(REDEV_LAYER_ID)) show(id, view.redevelopment);
    show(REDEV_NUMBER_LAYER, view.redevelopment && colorAssist);
  }, [mapReady, view.redevelopment, colorAssist]);

  // 15-1) 색 구분 돕기: 정비구역 색·무늬·테두리(paint만 바꾼다)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const rp = redevPaint(colorAssist);
    for (const layer of Object.keys(rp) as RedevLayer[]) setPaint(map, REDEV_LAYER_ID[layer], rp[layer]);
  }, [mapReady, colorAssist]);

  // 16) 정비구역 카드가 열려 있을 때 지도를 직접 움직이거나(끌기·휠·더블클릭) 구역 밖을 누르면 닫는다(사용자 요청)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !redevZone) return;
    const onMove = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) setRedevZone(null); // 사람이 움직인 경우만(코드가 옮긴 카메라는 제외)
    };
    const onClick = (e: MapLayerMouseEvent) => {
      const onZone = map.getLayer("hm-redev-fill") && map.queryRenderedFeatures(e.point, { layers: ["hm-redev-fill"] }).length > 0;
      if (!onZone) setRedevZone(null);
    };
    map.on("movestart", onMove);
    map.on("click", onClick);
    return () => {
      map.off("movestart", onMove);
      map.off("click", onClick);
    };
  }, [mapReady, redevZone]);

  // 19) 처음 로딩 화면: 시세를 받은 뒤 지도가 처음 한가해지면(첫 색칠 완료) 걷는다. 너무 오래 걸리면 20초에 걷는다
  useEffect(() => {
    const map = mapRef.current;
    // 보이는 지역 기준 색까지 칠한 뒤에 걷는다(걷힌 뒤 색이 한 번 더 바뀌지 않게)
    if (firstPaint || !mapReady || !map || !scaleMeasured) return;
    const done = () => setFirstPaint(true);
    map.once("idle", done);
    map.triggerRepaint();
    return () => {
      map.off("idle", done);
    };
  }, [mapReady, scaleMeasured, firstPaint]);
  useEffect(() => {
    const t = window.setTimeout(() => setLoaderTimedOut(true), 20_000);
    return () => window.clearTimeout(t);
  }, []);
  const loadStage: LoadStage =
    firstPaint || error || loaderTimedOut ? "done" : !mapReady ? "map" : !stats ? "data" : "draw";

  // 20) 보던 화면을 이 탭에 기억(새로고침하면 그대로). 지도를 다 옮긴 뒤와 선택·모드·유형이 바뀔 때
  const viewStateRef = useRef({ selectedCode, selectedName, mode, housingType });
  useEffect(() => {
    viewStateRef.current = { selectedCode, selectedName, mode, housingType };
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const save = () => {
      const c = map.getCenter();
      const st = viewStateRef.current;
      saveView({
        center: [c.lng, c.lat],
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
        code: st.selectedCode,
        name: st.selectedName,
        mode: st.mode,
        housingType: st.housingType,
      });
    };
    save();
    map.on("moveend", save);
    return () => {
      map.off("moveend", save);
    };
  }, [mapReady, selectedCode, selectedName, mode, housingType]);

  // 18) 커서 크기(지도 설정 슬라이더)
  useEffect(() => {
    void applyCursorScale(view.cursorScale);
  }, [view.cursorScale]);

  // 16-1) 상담창도 지도를 누르거나 직접 움직이면 닫는다(사용자 요청 2026-11-24). 대화 내용은 그대로 남는다
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !chatOpen) return;
    const onMove = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) setChatOpen(false); // 사람이 움직인 경우만
    };
    const onClick = () => setChatOpen(false);
    map.on("movestart", onMove);
    map.on("click", onClick);
    return () => {
      map.off("movestart", onMove);
      map.off("click", onClick);
    };
  }, [mapReady, chatOpen]);

  // 17) Esc: 선택 해제(설명 상자·지도 설정이 먼저 Esc를 썼으면 그쪽만)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return; // 입력 중인 Esc는 그 칸 몫
      selectRegion(null);
      setSelectedComplexId(null);
      setRedevZone(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 13) 지도 설정의 "지하철 노선" 켜기·끄기(노선·역 점·역 이름)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    for (const id of ["hm-subway-casing", "hm-subway", "hm-station-dots", "hm-station-labels"]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", view.subway ? "visible" : "none");
    }
  }, [mapReady, view.subway]);

  // 6) 지도 보기 설정: 시세 색 진하기
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    for (const lv of LEVELS) {
      map.setPaintProperty(`hm-fill-${lv}`, "fill-opacity", fillOpacity(view.priceStrength) as never);
      map.setLayoutProperty(`hm-nodata-${lv}`, "visibility", view.priceStrength > 0 ? "visible" : "none");
      // 색 구분 돕기의 "없음" 점무늬: 지역 색과 같은 진하기(끄면 투명)
      map.setPaintProperty(`hm-over-${lv}`, "fill-opacity", (colorAssist ? fillOpacity(view.priceStrength) : 0) as never);
    }
  }, [mapReady, view, colorAssist]);

  // 4) 선택한 지역에 테두리를 그린다(세 단계 모두 같은 조건, 그 단계에 없는 코드는 그려지지 않음)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const filter = ["==", ["get", "code"], selectedCode ?? ""] as never;
    for (const lv of LEVELS) {
      map.setFilter(`hm-selected-${lv}`, filter);
      map.setFilter(`hm-selected-glow-${lv}`, filter);
      map.setFilter(`hm-selected-frost-${lv}`, filter);
      // 선택한 지역은 흰 경계선을 빼서 파란 선 옆으로 다른 선이 비치지 않게 한다
      map.setFilter(`hm-line-${lv}`, ["all", ["==", ["get", "level"], lv], ["!=", ["get", "code"], selectedCode ?? ""]] as never);
    }
    const traceSource = map.getSource("selection-outline") as { setData: (d: unknown) => void } | undefined;
    // 어느 쪽으로 그리나: "trace" = 바깥 경계 데이터(기본), "appear" = 경계 데이터를 못 받았을 때 지도 타일 테두리
    let mode: "trace" | "appear" | null = null;
    let last: SelectionFrame | null = null;
    const paint = (f: SelectionFrame) => {
      last = f;
      const outline = mode === "trace";
      const tile = mode === "appear";
      const width = selectionWidth(f.width / SELECTION_WIDTH) as never;
      const none = selectionWidth(0) as never;
      // 바깥 빛(색 구분 돕기면 흰 테두리)의 투명도
      const glow = selectionGlowOpacity(f, colorAssistRef.current);
      for (const lv of LEVELS) {
        map.setPaintProperty(`hm-selected-${lv}`, "line-width", tile ? width : none);
        map.setPaintProperty(`hm-selected-glow-${lv}`, "line-opacity", tile ? glow : 0);
        map.setPaintProperty(`hm-selected-frost-${lv}`, "fill-opacity", f.glow > 0 ? 1 : 0);
      }
      map.setPaintProperty("hm-selection-line", "line-width", outline ? width : none);
      map.setPaintProperty("hm-selection-glow", "line-opacity", outline ? glow : 0);
      map.setLayoutProperty("hm-selection-trace", "visibility", outline && f.trace !== null ? "visible" : "none");
      if (outline && f.trace !== null) {
        map.setPaintProperty("hm-selection-trace", "line-gradient", traceGradient(f.trace, selColorRef.current) as never);
      }
    };
    selRepaintRef.current = () => {
      if (last) paint(last);
    };
    const noRepaint = () => {
      selRepaintRef.current = () => {};
    };
    // 지금 확대 단계의 벌만 받아 그리고, 구간을 넘을 때만 그 벌을 받아 바꿔 끼운다(받은 벌은 기억)
    const controller = new AbortController();
    const cache = new Map<string, OutlineLod["geometry"]>();
    let shown = "";
    let wanted = "";
    let onSource: ((e: { sourceId?: string; isSourceLoaded?: boolean }) => void) | null = null;
    const setGeometry = (geometry: OutlineLod["geometry"]) => {
      if (!geometry) return false;
      traceSource?.setData({ type: "Feature", geometry, properties: {} });
      // 미니맵도 이 테두리를 쓴다(새로 받지 않게 상태로 넘김)
      setSelectionOutline({ code: selectedCode!, geometry });
      return true;
    };
    const loadLod = async (name: string): Promise<OutlineLod["geometry"]> => {
      if (cache.has(name)) return cache.get(name) ?? null;
      const [lod] = await fetchRegionOutline(selectedCode!, name, { signal: controller.signal });
      cache.set(name, lod?.geometry ?? null);
      return lod?.geometry ?? null;
    };
    const showLod = () => {
      const name = outlineLodFor(map.getZoom());
      if (!selectedCode || name === shown || name === wanted) return;
      wanted = name;
      loadLod(name)
        .then((geometry) => {
          if (wanted !== name) return; // 그 사이 다른 단계로 넘어감
          if (setGeometry(geometry)) shown = name;
        })
        .catch(() => undefined);
    };
    map.on("zoom", showLod);
    if (!selectedCode) {
      traceSource?.setData(EMPTY_FC);
      paint(selectionFrame(Number.POSITIVE_INFINITY));
      return () => {
        noRepaint();
        map.off("zoom", showLod);
      };
    }
    paint(selectionFrame(0));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const run = (m: "trace" | "appear") => {
      if (mode) return;
      mode = m;
      // '동작 줄이기' 설정이면 바로 마지막 모습
      if (reduced) {
        paint(selectionFrame(Number.POSITIVE_INFINITY, m));
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const f = selectionFrame(now - start, m);
        paint(f);
        if (!f.done) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    // 경계를 따라 그려짐 → 빛 두 번 숨쉬기 → 멈춤. 경계 데이터를 0.4초 안에 못 받으면 지도 타일 테두리로 "나타남"
    const fallback = window.setTimeout(() => run("appear"), 400);
    // 경계 데이터는 지도의 작업 스레드가 처리한 뒤에야 그려진다. 그 전에 시계를 시작하면 선이 처음 보일 때
    // 이미 70% 가까이 진행돼 있었다(사용자 지적). 그래서 소스가 다 불러와진 뒤 다음 화면 갱신에서 시작한다.
    const first = outlineLodFor(map.getZoom());
    wanted = first;
    loadLod(first)
      .then((geometry) => {
        if (wanted !== first) return; // 그 사이 다른 단계로 넘어감(그쪽 벌을 showLod가 넣는다)
        // 0.4초가 지나 이미 "나타남"으로 그리는 중이어도 테두리는 넣어 둔다: 미니맵이 이 데이터를 쓰고,
        // 확대 단계를 넘을 때 벌을 바꿔 끼우는 기준(shown)도 된다(나타남 모드에서는 이 선을 그리지 않아 화면은 같다)
        if (!mode && geometry) {
          window.clearTimeout(fallback);
          onSource = (e) => {
            if (e.sourceId !== "selection-outline" || !e.isSourceLoaded) return;
            map.off("sourcedata", onSource!);
            onSource = null;
            requestAnimationFrame(() => run("trace"));
          };
          map.on("sourcedata", onSource);
        }
        if (setGeometry(geometry)) {
          shown = first;
          return;
        }
        // 이 단계에서는 너무 작아 사라진 벌이면 지도 타일 테두리로(미니맵은 더 확대해 원본 벌을 받을 때까지 숨김)
        setSelectionOutline({ code: selectedCode, geometry: null });
        window.clearTimeout(fallback);
        run("appear");
      })
      .catch((e: unknown) => {
        // 못 받으면 fallback 타이머가 "나타남"으로 진행한다. 미니맵은 맞출 테두리가 없어 숨긴다(다른 지역을 골라 취소된 것은 제외)
        if (!isAbort(e)) setSelectionOutline({ code: selectedCode, geometry: null });
      });
    return () => {
      noRepaint();
      controller.abort();
      window.clearTimeout(fallback);
      cancelAnimationFrame(raf);
      map.off("zoom", showLod);
      if (onSource) map.off("sourcedata", onSource);
    };
  }, [mapReady, selectedCode]);

  // 5) 검색 결과를 고르면: 그 지역 범위로 이동(그 단계가 보이게 확대 조정) → 상세 패널 열기
  // "처음 화면" 버튼: 오른쪽 클릭 세 번과 같은 일
  const resetView = () => {
    const map = mapRef.current;
    if (!map) return;
    historyRef.current.clear();
    syncBack();
    selectRegion(null);
    setSelectedComplexId(null);
    resetCamera(map);
  };

  /** 이전 화면으로: 카메라를 되돌리고, 그때 선택(지역·단지)을 담아 뒀으면 함께 되살린다 */
  const clearRestoreScroll = useCallback(() => setRestoreScroll(null), []);
  const goBack = (duration: number = MOTION.moveMs) => {
    const map = mapRef.current;
    const entry = historyRef.current.popEntry();
    syncBack();
    if (!map || !entry) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.easeTo({ ...entry.camera, duration: reduce ? 0 : duration, easing: easeInOutCubic });
    if (entry.sel) {
      setSelectedComplexId(entry.sel.complexId);
      selectRegion(entry.sel.code, entry.sel.name ?? null);
      setMyPageOpen(!!entry.sel.myPage);
      if (entry.sel.scroll) {
        setRestoreScroll(entry.sel.scroll);
        setRestoreFor(entry.sel.code);
      }
    }
  };
  useEffect(() => {
    goBackRef.current = goBack;
  });

  /**
   * 지역을 화면에 꽉 차게(이전 화면은 기록): 지도 더블클릭과 지역 패널의 "이 지역으로" 단추가 함께 쓴다.
   * 지도를 가리는 패널(오른쪽 패널·휴대폰 아래 시트)의 실제 자리를 재서 그 쪽을 비운다(lib/mapGestures paddingAvoiding)
   */
  /**
   * 지역 가운데로 카메라 이동(한 곳): 경계의 가운데를 패널에 가리지 않은 영역의 가운데에 두고, 확대는 zoomFor가 정한다
   * (fittedZoom = 경계가 다 보이는 확대). 되돌아가기 기록에 지금 카메라를 남긴다.
   * 쓰는 곳: 지역으로 이동(더블클릭·패널 단추·즐겨찾기), 확대 단계 눈금(선택한 지역이 있을 때)
   */
  const moveToRegion = (code: string, zoomFor: (fittedZoom: number) => number, sel?: SelectionState) => {
    fetchRegionOutline(code, "z0")
      .then(([lod]) => {
        const map = mapRef.current;
        const b = boundsOf(lod?.geometry ?? null);
        if (!map || !b) return;
        historyRef.current.push(cameraOf(map), sel);
        syncBack();
        const box = map.getContainer().getBoundingClientRect();
        const cover = map.getContainer().parentElement?.querySelector("[data-map-cover]")?.getBoundingClientRect();
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const padding = paddingAvoiding(
          { width: box.width, height: box.height },
          cover ? { left: cover.left - box.left, top: cover.top - box.top, width: cover.width } : null,
        );
        const fittedZoom = map.cameraForBounds(b, { padding })?.zoom ?? map.getZoom();
        map.easeTo({
          center: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2],
          zoom: zoomFor(fittedZoom),
          // 가린 쪽만큼 가운데를 옮긴다(padding 옵션은 지도에 남아 이후 이동까지 밀어서 쓰지 않는다)
          offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2],
          duration: reduce ? 0 : MOTION.moveMs,
          easing: easeInOutCubic,
        });
      })
      .catch(() => undefined);
  };
  /** 지역으로 이동: 확대는 단계 규칙으로(동은 늘 같은 확대, lib/levels regionViewZoom) */
  const fitRegion = (code: string, sel?: SelectionState) => moveToRegion(code, (fitted) => regionViewZoom(code, fitted), sel);
  useEffect(() => {
    fitRegionRef.current = fitRegion;
  });

  /**
   * 확대 단계 눈금에서 단계 이름을 누름: 그 단계에서 가장 축소된 확대로. 선택한 지역이 있으면 그 지역 가운데로 옮기며,
   * 없으면 지금 가운데 그대로 확대만 바꾼다(사용자 결정 2026-11-27)
   */
  const goToStage = (stage: ZoomStage) => {
    const zoom = stageEntryZoom(stage);
    if (selectedCode) {
      moveToRegion(selectedCode, () => zoom, selectionNow());
      return;
    }
    const map = mapRef.current;
    if (!map) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.easeTo({ zoom, duration: reduce ? 0 : MOTION.moveMs, easing: easeInOutCubic });
  };

  /** 미니맵을 누름: 큰 지도를 그 지점으로(확대·기울기·방향은 그대로). 이전 화면을 기록해 오른쪽 두 번 클릭으로 돌아온다 */
  const jumpFromMiniMap = (to: LngLat) => {
    const map = mapRef.current;
    if (!map) return;
    historyRef.current.push(cameraOf(map));
    syncBack();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.easeTo({ center: to, duration: reduce ? 0 : MOTION.moveMs, easing: easeInOutCubic });
  };
  // 미니맵에 그릴 동(아니면 숨김·인스턴스 없음): 동을 골라 두고 단지·3D 단계, 휴대폰 폭이 아닐 때(lib/miniMap miniMapCode)
  const outlineMissing = selectionOutline?.code === selectedCode && !selectionOutline.geometry;
  const miniCode = mapInstance && !phone ? miniMapCode(selectedCode, zoomStage, outlineMissing) : null;

  /** 되돌아갈 때 되살릴 지금 선택(지역·단지·지역 패널 스크롤·마이페이지) */
  const selectionNow = (): SelectionState => ({
    code: selectedCode,
    name: selectedName,
    complexId: selectedComplexId,
    scroll: regionScrollRef.current,
    myPage: myPageOpen,
  });

  /** 마이페이지 즐겨찾기에서 지역으로: 지금 화면·선택을 기록하고 그 지역을 고른 뒤 화면에 맞춘다 */
  const openRegionFromFavorite = (code: string, name: string) => {
    const sel = selectionNow();
    setSelectedComplexId(null);
    selectRegion(code, name);
    fitRegion(code, sel);
  };

  /** 지역 거래 목록·즐겨찾기에서 단지로: 지금 화면·선택을 기록하고 단지 위치로 날아가 단지 패널을 연다 */
  const openComplexFromTrade = (complexId: number, type: HousingType | null = null) => {
    const map = mapRef.current;
    if (type) setHousingType(type); // 즐겨찾기에서 열면 그 단지의 유형으로(검색과 같게)
    if (map) historyRef.current.push(cameraOf(map), selectionNow());
    syncBack();
    setSelectedComplexId(complexId);
    fetchComplexDetail(complexId)
      .then((d) => {
        if (!map || d.lng == null || d.lat == null) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        map.flyTo({ center: [d.lng, d.lat], zoom: Math.max(map.getZoom(), 16), duration: reduce ? 0 : MOTION.moveMs, easing: easeInOutCubic });
      })
      .catch(() => {
        // 위치를 못 받으면 패널만 연다
      });
  };

  const onSearchSelect = (item: SearchItem) => {
    const map = mapRef.current;
    if (map) historyRef.current.push(cameraOf(map)); // 오른쪽 두 번 클릭으로 검색 전 화면으로 돌아갈 수 있게
    syncBack();
    if (map && item.bbox) {
      const camera = map.cameraForBounds(item.bbox, { padding: 60 });
      if (camera) {
        map.flyTo({ ...camera, zoom: clampZoomToLevel(item.level, camera.zoom ?? map.getZoom()), duration: MOTION.moveMs, easing: easeInOutCubic });
      }
    }
    if (item.housing_type) setHousingType(item.housing_type); // 단지를 골랐으면 그 단지의 유형으로
    setSelectedComplexId(null);
    selectRegion(item.code, item.kind === "region" ? item.name : null);
  };

  // 위쪽 막대 아래 끝(px): 오른쪽 패널·상담 창의 시작 높이(사용자 지적 2026-11-25: 패널이 상담·로그인 단추를 가림)
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarBottom, setToolbarBottom] = useState(76);
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const measure = () => setToolbarBottom(Math.round(el.getBoundingClientRect().height) - 8);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    // overflow-clip: 패널이 화면 밖에서 미끄러져 들어오는 동안 창에 스크롤 막대가 잠깐 생겼다 사라지던(번쩍임) 문제 방지(2026-11-26)
    <div className="relative h-full w-full overflow-clip" style={{ "--hm-top": `${toolbarBottom}px` } as React.CSSProperties}>
      <div ref={containerRef} className="h-full w-full" aria-label="대한민국 시세 지도" />
      {/* 확대 단계 눈금: 화면 가장 왼쪽 가운데. 지도 바로 다음·겹침 순서 없음 → 다른 패널·범례가 모두 덮는다(사용자 결정 2026-11-27).
          휴대폰은 왼쪽에 예산 패널·범례가 차지해 숨긴다 */}
      <div className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 max-sm:hidden">
        <ZoomScale map={mapInstance} onStage={goToStage} />
      </div>
      {/* 3D 단계 미니맵(사용자 요청 2026-11-28) 자리: 오른쪽 패널(지역·단지) 바로 왼쪽, 패널 아래 끝(5.5rem)과 같은 높이.
          미니맵은 동을 골라 둔 동안만 뜨고 그때는 늘 오른쪽 패널이 열려 있어서, 패널 왼쪽 아래가 "보이는 지도"의 오른쪽 아래 구석이다.
          왼쪽은 확대 단계 눈금·범례·예산 패널, 아래 가운데는 단추 줄(바닥에서 24~68px)이라 넓은 창에서는 아무것과도 겹치지 않는다.
          겹침 순서는 확대 단계 눈금처럼 지도 바로 위(z 없음, 다른 표시보다 앞서 둠): 좁은 창에서 범례·재리·정비구역 카드·상담 창이
          닿으면 그쪽이 덮는다(미니맵은 보조 정보라 가려져도 되고, 조작 단추를 가리면 안 된다).
          패널 뒤에서 미끄러져 나온다(side right). 휴대폰 폭은 오른쪽 패널이 아래 시트라 자리가 없어 그리지 않는다(miniCode) */}
      <div className="pointer-events-none absolute bottom-[5.5rem] [&>*]:pointer-events-auto" style={{ right: `calc(${PANEL_LEFT_EDGE} + 0.75rem)` }}>
        <SlidePresence
          value={miniCode}
          side="right"
          render={(code) =>
            mapInstance && (
              <MiniMap
                map={mapInstance}
                code={code}
                target={selectionOutline?.code === code ? selectionOutline : null}
                name={selectedCode === code ? selectedName : null}
                onJump={jumpFromMiniMap}
              />
            )
          }
        />
      </div>
      <SplashLoader stage={loadStage} />
      {/* 위쪽 막대: 이름+검색, 지도 모드, 주택 유형(애플 HIG 시안 1번).
          높이(두 줄로 접힐 때 포함)를 --hm-top으로 알려, 오른쪽 패널·상담 창이 상담·로그인 단추를 가리지 않게 그 아래에서 시작한다 */}
      {/* 위쪽 막대: 컴퓨터 화면(640px~)에서는 창을 줄여도 한 줄을 유지하고, 대신 로고·검색칸·단추를 단계적으로 줄인다
          (사용자 요청 2026-11-26). 1280px 미만: 로고·여백 축소, 상담은 아이콘만.
          1024px 미만: 로고를 줄인 "HsM", 주택 유형은 펼침 단추 하나로. 휴대폰(640px 미만)은 두 줄 */}
      <div ref={toolbarRef} className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center gap-2 p-4 sm:flex-nowrap sm:p-5 lg:gap-3 [&>*]:pointer-events-auto">
        <div className="flex w-full items-center gap-3 sm:w-auto sm:min-w-0 sm:flex-1 sm:gap-2 lg:gap-3 xl:flex-none">
          {/* 워드마크: 픽셀 글꼴 Micro 5(layout.tsx의 --font-logo)를 배경 없이 지도 위에 크게(2026-11-26).
              밝은 글자 + 진한 테두리 + 오른쪽 아래 입체 그림자(hm-logo, 사용자 시안). 소문자 s만 강조색(밝은 파랑).
              크기: Micro 5 대문자는 글자 크기의 750/1650. 검색칸(48px)과 꼭 같은 106px는 너무 커서(사용자 의견 2026-11-26)
              72px(대문자 약 33px, 검색칸의 약 2/3)로. 줄 높이를 대문자 높이와 같게 두어 검색칸과 가운데 맞춤(휴대폰 52px)
              누르면 처음 화면으로(선택 해제 + 한반도 전체, "처음 화면" 단추와 같음) */}
          <h1 className="shrink-0">
            <button
              type="button"
              onClick={resetView}
              aria-label="HOWs MUCH (하우스머치) 처음 화면으로"
              title="처음 화면으로"
              className="hm-logo block select-none whitespace-nowrap rounded-[6px] font-[family-name:var(--font-logo)] text-[52px] font-normal leading-[24px] tracking-[0.02em] text-[#f2f2f4] outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] sm:text-[44px] sm:leading-[20px] lg:text-[56px] lg:leading-[26px] xl:text-[72px] xl:leading-[33px]"
            >
              {/* 1024px 미만은 줄인 로고 HsM(같은 글꼴·색·입체 그림자) */}
              <span className="lg:hidden" aria-hidden="true">
                H<span className="text-[#4da3ff]">s</span>M
              </span>
              <span className="max-lg:hidden" aria-hidden="true">
                HOW<span className="text-[#4da3ff]">s</span>
                <span className="ml-[0.3em]">MUCH</span>
              </span>
            </button>
          </h1>
          <div className="hm-glass flex h-12 min-w-0 flex-1 items-center rounded-[14px] px-2 sm:min-w-[7rem] xl:w-[17rem] xl:flex-none">
            {/* 선택이 바뀌거나 풀리면 검색칸 글자도 비운다(옛 지역 이름이 남지 않게) */}
            <SearchBox key={selectedCode ?? "none"} onSelect={onSearchSelect} />
          </div>
        </div>
        <div role="radiogroup" aria-label="지도 모드" className="hm-glass hm-seg-slide flex shrink-0 gap-0.5 rounded-xl p-[3px] text-[13px] lg:text-[14px]">
          <SegIndicator watch={mode} />
          <button
            type="button"
            role="radio"
            aria-checked={mode === "price"}
            onClick={() => setMode("price")}
            data-label="시세"
            className="hm-seg-item whitespace-nowrap px-2.5 py-2 lg:px-3 xl:px-4"
          >
            시세
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "budget"}
            onClick={() => (loggedIn ? setMode("budget") : setLoginFor("살 수 있는 곳"))}
            title={loggedIn ? "내 예산으로 살 수 있는 최대 집값 계산" : "로그인 후 이용할 수 있습니다"}
            data-label="살 수 있는 곳"
            className={`hm-seg-item relative whitespace-nowrap px-2.5 py-2 lg:px-3 xl:px-4 ${loggedIn ? "" : "text-[#8e8e93]"}`}
          >
            {/* 자물쇠는 모서리에: 글자 폭(굵은 글씨 자리 확보)을 바꾸지 않게 */}
            {!loggedIn && <LockMark className="absolute -right-1 -top-1.5" />}
            살 수 있는 곳
          </button>
        </div>
        <TypeSwitch value={housingType} onChange={setHousingType} />
        <button
          type="button"
          onClick={() => {
            setChatMounted(true);
            setChatOpen((o) => !o);
            markChatActivity();
          }}
          aria-expanded={chatOpen}
          aria-label="상담"
          title={loggedIn ? "재리에게 물어보기" : "로그인 후 이용할 수 있습니다"}
          className={`hm-glass relative flex h-[46px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-[14px] font-medium xl:px-4 ${chatOpen ? "text-[#0058b0]" : loggedIn ? "text-[#1d1d1f]" : "text-[#8e8e93]"}`}
        >
          {!loggedIn && <LockMark className="absolute -right-1 -top-1.5" />}
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
          </svg>
          {/* 좁은 컴퓨터 화면에서는 아이콘만(이름은 aria-label·title로) */}
          <span className="max-xl:hidden">상담</span>
        </button>
        <AuthMenu
          onOpenFeedback={() => setFeedbackOpen(true)}
          onOpenMyPage={() => {
            setSelectedComplexId(null);
            selectRegion(null);
            setMyPageOpen(true);
          }}
        />
        <Presence value={loginFor} render={(f, cls) => <LoginPrompt feature={f} cls={cls} onClose={() => setLoginFor(null)} />} />
        {/* 의견 보내기: 보내던 화면(지역·단지 선택, 모드)을 함께 보낸다 */}
        <Presence
          value={feedbackOpen ? feedbackPage : null}
          render={(page, cls) => <FeedbackDialog page={page} cls={cls} onClose={() => setFeedbackOpen(false)} />}
        />
        <Presence
          value={error}
          render={(err, cls) => (
            <p role="alert" className={`${cls} rounded-md bg-white/95 px-3 py-1.5 text-sm text-red-700 shadow`}>
              {err}. 잠시 뒤 다시 시도해 주세요.
            </p>
          )}
        />
      </div>
      {/* 예산 패널 자리: 모든 폭에서 머리가 끝나는 높이(--hm-top) 바로 아래, 왼쪽. 머리가 두 줄로 접혀도 겹치지 않는다
          (예전엔 컴퓨터는 5.25rem 고정, 휴대폰은 아래에 붙어 접힌 손잡이가 머리·아래 단추 줄과 겹쳤다, 사용자 보고 2026-11-27).
          틀은 누르기를 통과시킨다(패널 안에서 보이는 것만 눌림). 휴대폰은 지역 패널이 열려 있으면 아래 단추 줄처럼 잠시 숨긴다 */}
      <div className={`pointer-events-none absolute inset-x-4 top-[var(--hm-top)] z-10 flex sm:inset-x-auto sm:left-4 ${sidePanelOpen ? "max-sm:hidden" : ""}`}>
        <SlidePresence
          value={mode === "budget" ? "budget" : null}
          side="left"
          render={() => (
          <BudgetPanel
            regionCode={selectedCode ?? SEOUL_CODE}
            regionLabel={selectedCode ? (selectedName ?? "선택한 지역") : "서울"}
            housingType={housingType}
            onAffordability={setAffordability}
            collapsed={budgetCollapsed}
            onCollapsedChange={setBudgetCollapsed}
            steps={budgetStepColors}
            mapCount={
              budgetColoring && stats
                ? { inside: budgetColoring.inside, total: budgetColoring.total, level: LEVEL_LABEL[stats.level] }
                : null
            }
          />
          )}
        />
      </div>
      {/* 범례 자리: 시세·살 수 있는 곳 모두 왼쪽 아래. 살 수 있는 곳의 예산 패널(범례와 같은 20rem 폭)은 범례 높이만큼 짧아진다.
          휴대폰은 펼친 예산 패널이 화면을 덮으므로 그때만 범례를 숨기고, 밀어 넣으면 시세처럼 보인다(사용자 보고 2026-11-27) */}
      <div
        ref={legendBoxRef}
        // 시세·살 수 있는 곳 모두 같은 자리(왼쪽 아래, 사용자 결정 2026-11-26). 예산 패널은 범례 높이(--hm-legend-h)만큼
        // 짧아져 겹치지 않는다
        className={`pointer-events-none absolute bottom-[calc(32px+var(--hm-legend-lift,0px))] left-4 transition-[bottom] duration-300 ease-[var(--hm-ease-in-out)] motion-reduce:transition-none [&>*]:pointer-events-auto ${mode === "budget" && !budgetCollapsed ? "hidden sm:block" : ""}`}
      >
        {/* 접기·펼치기·모드 바뀜에 크기가 자연스럽게 변하도록(MorphBox) */}
        {/* 크기 움직임은 접기·펼치기·모드 바뀜에만(확대 단계를 바꿔 데이터가 바뀔 때는 움직이지 않게, 2026-11-26) */}
        <MorphBox stateKey={`${mode}:${legendFold.collapsed}`}>
        {mode === "budget" ? (
          // 살 수 있는 곳: 초록 히트맵이 무엇인지(사용자 요청 2026-11-26)
          <BudgetLegend
            {...legendProps}
            steps={budgetStepColors}
            count={
              budgetColoring && stats
                ? { inside: budgetColoring.inside, total: budgetColoring.total, level: LEVEL_LABEL[stats.level] }
                : null
            }
          />
        ) : (
          <Legend
            stats={stats}
            scale={scale}
            ramp={ramp}
            regulated={view.regulated && !!regulated}
            redevelopment={view.redevelopment}
            {...legendProps}
          />
        )}
        </MorphBox>
      </div>
      {/* 홈·나침반·지도 설정: 화면 아래 가운데에 고정(사용자 결정 2026-11-24). 오른쪽 상세 패널이 열려도 밀리지 않는다 */}
      <div
        ref={dockRef}
        className={`pointer-events-none absolute bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-end gap-2 [&>*]:pointer-events-auto ${sidePanelOpen ? "max-sm:hidden" : ""}`}
      >
        {/* 재리: 홈 버튼 왼쪽에 고정(사용자 결정 2026-11-24) */}
        <JaeriAssistant
          loggedIn={loggedIn}
          chatOpen={chatOpen}
          onOpenChat={() => {
            setChatMounted(true);
            setChatOpen(true);
          }}
          onAsk={(text) => {
            setChatMounted(true);
            setChatOpen(true);
            setAskRequest({ id: Date.now(), text });
          }}
        />
        <button
          type="button"
          onClick={resetView}
          aria-label="처음 화면으로(한반도 전체)"
          title="처음 화면으로 · 오른쪽 클릭 세 번과 같음"
          className="hm-glass grid size-11 place-items-center rounded-full text-[#3a3a3c] hover:text-[#1d1d1f]"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 11l9-7 9 7" />
            <path d="M5 10v10h14V10" />
          </svg>
        </button>
        <Compass map={mapInstance} />
        {/* 재리 옷장(specs/002): 지도 위 보물상자·첫 로그인 수박 선물(로그인했을 때만, 옷장을 받아야 뜸) */}
        {loggedIn && <TreasureChest map={mapInstance} />}
        {loggedIn && <WelcomeGift />}
        <MapControls
          key={loggedIn ? "in" : "out"} // 로그아웃하면 열려 있던 지도 설정 창을 닫는다
          locked={!loggedIn}
          onLocked={() => setLoginFor("지도 설정")}
          value={view}
          themeKind={mode}
          onChange={(next) => {
            // 사용자가 직접 바꾼 순간에만 저장한다(첫 화면의 기본값으로 저장된 선택을 덮어쓰던 문제 수정)
            if (!sameTheme(next.theme, view.theme)) saveTheme(next.theme, "price");
            if (!sameTheme(next.budgetTheme, view.budgetTheme)) saveTheme(next.budgetTheme, "budget");
            if (next.cursorScale !== view.cursorScale) saveCursorScale(next.cursorScale);
            setView(next);
          }}
        />
      </div>
      {/* 마커가 너무 많아 일부만 보일 때: 위쪽 막대 아래 가운데 작은 안내(서버 truncated) */}
      <Presence
        value={truncated.complexes || truncated.facilities || null}
        render={(_, cls) => (
          <p
            role="status"
            className={`${cls} hm-glass pointer-events-none absolute left-1/2 top-[var(--hm-top)] z-20 -translate-x-1/2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium text-[#3a3a3c]`}
          >
            이 범위에는 표시할 곳이 많아 일부만 보여요 · 더 확대해 보세요
          </p>
        )}
      />
      {/* 가장 비싼 단지의 황금 알약: 지도 마커라 지도 틀 안(보물상자 마커보다 아래)에 그려진다. 누르면 지도 알약과 같이 단지를 연다 */}
      <PriciestPill
        map={mapInstance}
        pick={priciest}
        selected={priciestId != null && priciestId === selectedComplexId}
        onSelect={(id) => {
          setChatOpen(false); // 지도 알약을 누를 때(지도 클릭 16-1)처럼 상담창을 닫는다
          setSelectedComplexId(id);
        }}
      />
      <div className="absolute bottom-24 left-1/2 z-30 -translate-x-1/2">
        <GestureHint />
        <BudgetHint active={mode === "budget"} />
      </div>
      {chatMounted && (
        <div
          inert={!chatOpen}
          // 움직임 대상은 translate(Tailwind 4의 translate-x/y는 transform이 아니라 translate 속성이라 예전엔 움직임이 없었다, 2026-11-26).
          // starting:는 처음 나타날 때(상담 창을 처음 열 때)의 출발 모습: 옆(휴대폰은 아래)에서 미끄러져 들어온다
          className={`absolute inset-x-4 bottom-8 z-40 flex transition-[translate,opacity] duration-[450ms] ease-[var(--hm-ease-in-out)] motion-reduce:transition-none sm:inset-x-auto sm:bottom-auto sm:top-[var(--hm-top)] ${
            chatSide === "right" ? "sm:right-4" : "sm:left-4"
          } ${
            chatOpen
              ? `translate-x-0 translate-y-0 opacity-100 starting:opacity-0 max-sm:starting:translate-y-[calc(100%+2rem)] ${chatSide === "right" ? "sm:starting:translate-x-[calc(100%+2rem)]" : "sm:starting:-translate-x-[calc(100%+2rem)]"}`
              : `pointer-events-none opacity-0 max-sm:translate-y-[calc(100%+2rem)] ${chatSide === "right" ? "sm:translate-x-[calc(100%+2rem)]" : "sm:-translate-x-[calc(100%+2rem)]"}`
          }`}
        >
          <ChatPanel
            // 로그인한 사람이 바뀌면(로그아웃 포함) 대화·남은 수를 새로(이전 계정 대화가 남지 않게, 2026-11-26 검토)
            key={loggedIn ? `${me?.provider}:${me?.nickname}` : "out"}
            side={chatSide} onDock={setChatSide} onClose={() => setChatOpen(false)} askRequest={askRequest} />
        </div>
      )}
      {/* 패널은 모두 SlidePresence로 미끄러져 여닫는다(사용자 결정 2026-11-23) */}
      <div className="absolute bottom-[5.5rem] left-1/2 z-20 -translate-x-1/2">
        <SlidePresence
          value={view.redevelopment ? redevZone : null}
          side="bottom"
          render={(zone) => <RedevCard zone={zone} onClose={() => setRedevZone(null)} />}
        />
      </div>
      {/* 단지 상세가 열려 있으면 그것을, 아니면 지역 상세를 보여 준다 */}
      <div className="absolute inset-x-4 bottom-8 flex justify-center sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-[var(--hm-top)]">
        <SlidePresence
          value={selectedComplexId}
          side="right"
          className="max-sm:w-full" // 휴대폰 폭: 내용 길이와 상관없이 패널이 화면 폭을 채우게
          render={(id) => (
            <ComplexPanel
              complexId={id}
              onClose={() => setSelectedComplexId(null)}
              onBack={canGoBack ? () => goBack() : undefined}
              onLocked={setLoginFor}
            />
          )}
        />
      </div>
      {/* 마이페이지: 오른쪽 패널 자리(지역·단지를 고르면 그 패널이 넘겨받는다) */}
      <div className="absolute inset-x-4 bottom-8 flex justify-center sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-[var(--hm-top)]">
        <SlidePresence
          value={myPageOpen && me?.logged_in ? me : null}
          side="right"
          className="max-sm:w-full" // 휴대폰 폭: 내용 길이와 상관없이 패널이 화면 폭을 채우게
          render={(m) => (
            <MyPagePanel
              me={m}
              onClose={() => setMyPageOpen(false)}
              onOpenComplex={openComplexFromTrade}
              onOpenRegion={openRegionFromFavorite}
            />
          )}
        />
      </div>
      {/* 지역 상세: 유형을 바꾸면 같은 지역의 다른 유형 시세로 다시 불러온다 */}
      <div className="absolute inset-x-4 bottom-8 flex justify-center sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-[var(--hm-top)]">
        <SlidePresence
          value={selectedComplexId == null ? selectedCode : null}
          side="right"
          className="max-sm:w-full" // 휴대폰 폭: 내용 길이와 상관없이 패널이 화면 폭을 채우게
          render={(code) => (
            <RegionPanel
              code={code}
              housingType={housingType}
              onClose={() => selectRegion(null)}
              regulated={regulated ? regulatedAreaFor(regulated.items, code) : null}
              regulatedNote={regulated?.ltv_note}
              onOpenComplex={openComplexFromTrade}
              onFitRegion={() => fitRegion(code)}
              onLocked={setLoginFor}
              onBack={canGoBack ? () => goBack() : undefined}
              onScrollPos={(y) => {
                regionScrollRef.current = y;
              }}
              restoreScroll={restoreFor === code ? restoreScroll : null}
              onScrollRestored={clearRestoreScroll}
            />
          )}
        />
      </div>
    </div>
  );
}
