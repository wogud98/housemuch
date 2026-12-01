/**
 * 단지 마커 모양(애플 지도 방식): 흰 알약에 평당가, 선택하면 파란 알약. 알약이 겹쳐 숨겨져도 점은 남는다.
 * 검은 점 하나(지름 10px)는 잘 안 보이고 누르기 어려웠다(사용자 지적, 2026-11-23).
 *
 * 알약은 늘일 수 있는 작은 이미지 한 장(icon-text-fit)이라 글자 길이에 맞게 늘어나고, 그리는 비용이 적다.
 */

import { formatKrw, perPyeong } from "@/lib/colors";
export const PILL_IMAGE = "hm-pill";
export const PILL_IMAGE_SELECTED = "hm-pill-selected";

/** 점 주변 이 반지름(px) 안을 누르면 그 단지를 고른다(손가락·마우스 모두 편하게, HIG 최소 44pt의 절반 남짓). */
export const COMPLEX_HIT_RADIUS = 14;

/** 글자 둘레 여백(위·오른쪽·아래·왼쪽 px). 두 줄일 때도 글자가 알약 밖으로 나가지 않게 넉넉히. */
export const PILL_PADDING: [number, number, number, number] = [5, 10, 5, 10];

/** 이 단계부터 알약에 단지 이름도 함께(그 전에는 평당가만, 값이 없으면 이름). */
export const COMPLEX_NAME_ZOOM = 16;

/**
 * 알약 글자 크기(px)·줄 높이(글자 크기의 배수)·점에서 띄우는 거리(글자 크기의 배수, 위로).
 * 지도 레이어(KoreaMap hm-complex-labels)와 HTML로 그리는 황금 알약(PriciestPill)이 이 값을 함께 써서 크기·자리가 같다.
 */
export const PILL_TEXT_SIZE = 12;
export const PILL_LINE_HEIGHT = 1.25;
export const PILL_TEXT_OFFSET_EM = 0.9;
/** 알약 아래 끝이 점보다 위로 떨어진 거리(px): 글자 상자 아래 끝(띄운 거리) − 아래 여백 */
export const PILL_LIFT = PILL_TEXT_OFFSET_EM * PILL_TEXT_SIZE - PILL_PADDING[2];

export interface PillStyle {
  fill: string;
  stroke: string;
}

export const PILL_STYLES: Record<typeof PILL_IMAGE | typeof PILL_IMAGE_SELECTED, PillStyle> = {
  [PILL_IMAGE]: { fill: "#ffffff", stroke: "rgba(0,0,0,0.16)" },
  [PILL_IMAGE_SELECTED]: { fill: "#0a84ff", stroke: "#ffffff" },
};

/** 알약 글자: 확대 전에는 짧게(평당가), 많이 확대하면 이름 + 평당가 두 줄. */
export function pillTextExpression(): unknown {
  return ["step", ["zoom"], ["get", "short"], COMPLEX_NAME_ZOOM, ["get", "full"]];
}

/** pillTextExpression과 같은 규칙을 HTML 알약(황금 알약)에 */
export function pillText(p: { short: string; full: string }, zoom: number): string {
  return zoom >= COMPLEX_NAME_ZOOM ? p.full : p.short;
}

/** 황금 알약 후보: 화면에 그려진 단지 하나(지도 GeoJSON 속성에서) */
export interface PillCandidate {
  id: number;
  /** 알약 값(평당가)의 바탕인 ㎡당 중위가. 없으면 알약에 이름만 나오므로 후보가 아니다 */
  perM2: number | null;
  /** 최근 12개월 거래 수 */
  n: number;
}

/**
 * 화면에서 가장 비싼 단지 하나(황금 알약, 사용자 요청 2026-11-28).
 * 알약 값(평당가)은 ㎡당 중위가에 같은 수를 곱해 반올림한 것이라, 반올림 전 값(㎡당 중위가)으로 비교한다
 * (알약 글자가 같아 보여도 실제로 더 비싼 쪽). 값이 똑같으면 하나만 고른다:
 * 거래가 많은 단지(겹칠 때 지도가 먼저 그리는 쪽과 같은 규칙) → 그래도 같으면 id가 작은 단지.
 * 지도 데이터 순서·같은 단지가 두 번 들어와도 늘 같은 하나가 나온다. 후보가 없으면 null.
 */
export function pickPriciest<T extends PillCandidate>(candidates: Iterable<T>): T | null {
  let best: T | null = null;
  for (const c of candidates) {
    if (c.perM2 == null || !Number.isFinite(c.perM2)) continue;
    if (
      best === null ||
      c.perM2 > (best.perM2 as number) ||
      (c.perM2 === best.perM2 && (c.n > best.n || (c.n === best.n && c.id < best.id)))
    ) {
      best = c;
    }
  }
  return best;
}

/**
 * 기울인(3D) 지도에서 알약이 그려지는 배율. MapLibre는 화면을 향한 글자·아이콘을 카메라와의 거리에 따라
 * 0.5 + 0.5 × (가운데까지 거리 ÷ 그 점까지 깊이)배로 그린다(symbol 셰이더의 perspective_ratio, 0~4로 자름):
 * 먼 위쪽 알약은 작게, 가까운 아래쪽은 크게. 평평한 땅이면 그 깊이 비가 1 + tan(기울기) × (점의 화면 높이 − 가운데) ÷ 초점 거리
 * (초점 거리 = 화면 높이 / 2 / tan(세로 시야각 / 2))라, 공개 API 값만으로 지도 알약과 같은 배율을 낸다(HTML 황금 알약용).
 */
export function pillPerspectiveScale(v: { pitchDeg: number; fovDeg: number; height: number; centerY: number; y: number }): number {
  const focal = v.height / 2 / Math.tan((v.fovDeg * Math.PI) / 360);
  const ratio = 1 + Math.tan((v.pitchDeg * Math.PI) / 180) * ((v.y - v.centerY) / focal);
  return Math.min(4, Math.max(0, 0.5 + 0.5 * ratio));
}

/** 알약 이미지(가운데가 늘어나는 둥근 사각형). MapLibre addImage에 stretch·content와 함께 넘긴다. */
export function drawPill(style: PillStyle, ratio = 2) {
  const h = 24;
  const r = 12;
  const w = 32;
  const canvas = document.createElement("canvas");
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(ratio, ratio);
  // 이미지 전체가 글자 상자 + 여백(PILL_PADDING)에 맞춰진다
  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, r - 1);
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = style.stroke;
  ctx.stroke();
  const px = (v: number) => v * ratio;
  return {
    data: ctx.getImageData(0, 0, canvas.width, canvas.height),
    options: {
      pixelRatio: ratio,
      // 둥근 끝(12px)은 그대로 두고 가운데만 늘린다
      stretchX: [[px(r), px(w - r)]] as [number, number][],
      stretchY: [[px(r - 2), px(h - r + 2)]] as [number, number][],
    },
  };
}

/**
 * 단지 알약 글자: 범례에서 고른 기준(사용자 피드백 2026-12-01: 알약이 평당가로만 보임). 거래가면 거래가 중위값,
 * 평당가면 ㎡당 중위가 × 3.3058. 값이 없으면 null(이름만). "가장 비싼 곳" 순위는 기준과 관계없이 ㎡당 값(넓은 집이 늘 이기지 않게)
 */
export function markerPrice(
  m: { median_per_m2: number | null; median_price_krw?: number | null },
  metric: "median_per_m2" | "median_price_krw",
): string | null {
  if (metric === "median_price_krw") return m.median_price_krw != null ? formatKrw(m.median_price_krw) : null;
  return m.median_per_m2 != null ? formatKrw(perPyeong(m.median_per_m2)) : null;
}
