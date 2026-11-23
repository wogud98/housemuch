/**
 * 단지 마커 모양(애플 지도 방식): 흰 알약에 평당가, 선택하면 파란 알약. 알약이 겹쳐 숨겨져도 점은 남는다.
 * 검은 점 하나(지름 10px)는 잘 안 보이고 누르기 어려웠다(사용자 지적, 2026-11-23).
 *
 * 알약은 늘일 수 있는 작은 이미지 한 장(icon-text-fit)이라 글자 길이에 맞게 늘어나고, 그리는 비용이 적다.
 */
export const PILL_IMAGE = "hm-pill";
export const PILL_IMAGE_SELECTED = "hm-pill-selected";

/** 점 주변 이 반지름(px) 안을 누르면 그 단지를 고른다(손가락·마우스 모두 편하게, HIG 최소 44pt의 절반 남짓). */
export const COMPLEX_HIT_RADIUS = 14;

/** 글자 둘레 여백(위·오른쪽·아래·왼쪽 px). 두 줄일 때도 글자가 알약 밖으로 나가지 않게 넉넉히. */
export const PILL_PADDING: [number, number, number, number] = [5, 10, 5, 10];

/** 이 단계부터 알약에 단지 이름도 함께(그 전에는 평당가만, 값이 없으면 이름). */
export const COMPLEX_NAME_ZOOM = 16;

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
