/**
 * 생활 시설 칩·마커 모양 (T-010, 애플 HIG 방향으로 개편 2026-11-19).
 *
 * 누구나 알아보는 아이콘으로 구분한다: 학교 = 학사모, 유치원 = 아기 얼굴, 병원 = 십자가 붙은 건물, 약국 = 알약, 마트 = 쇼핑카트, 공원 = 나무.
 * 아이콘 모양이 다르므로 색만으로 구분하지 않는다(색각 이상 사용자 배려).
 * 색은 시세 색(인디고)과 겹치지 않고, 흰 아이콘과 대비 3:1 이상인 청록·빨강·주황(애플 시스템 색의 진한 변형).
 *
 * 아이콘 모양: Lucide(ISC 라이선스, https://lucide.dev) graduation-cap · hospital · shopping-cart를 24×24 기준으로 옮김.
 * 애플 SF Symbols는 애플 기기 밖(웹)에서 쓸 수 없는 라이선스라 비슷한 선 아이콘을 쓴다.
 */
import type { FacilityKind } from "@/lib/api";

/**
 * 생활 시설 대분류(사용자 결정 2026-11-26: 칩이 늘어나도 찾기 쉽게 묶음). 서버는 세부 종류(kind)로 다루고 화면만 묶는다.
 * 새 시설은 여기 한 곳에만 넣으면 칩·지도 아이콘·요청이 모두 따라간다(FACILITY_KINDS는 이 목록에서 만든다).
 * 예정: 교육 ← 어린이집(인증키 승인 뒤)
 */
export const FACILITY_GROUPS: readonly { label: string; kinds: readonly FacilityKind[] }[] = [
  { label: "교육", kinds: ["school", "kindergarten"] },
  { label: "의료", kinds: ["hospital", "pharmacy"] },
  { label: "생활", kinds: ["store", "park"] },
];

export const FACILITY_KINDS: readonly FacilityKind[] = FACILITY_GROUPS.flatMap((g) => g.kinds);

/** 24×24 선 아이콘: path 목록 + 원(cx, cy, r) 목록. 칩(SVG)과 지도 이미지(Canvas)가 같은 모양을 쓴다. */
export interface IconShape {
  paths: readonly string[];
  circles?: readonly (readonly [number, number, number])[];
  strokeWidth: number;
}

export const FACILITY_STYLE: Record<FacilityKind, { label: string; color: string; hint: string; icon: IconShape }> = {
  school: {
    label: "학교",
    color: "#0B7A75",
    hint: "초·중·고",
    icon: {
      paths: [
        "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z",
        "M22 10v6",
        "M6 12.5V16a6 3 0 0 0 12 0v-3.5",
      ],
      strokeWidth: 2,
    },
  },
  kindergarten: {
    label: "유치원",
    color: "#7A4FD0",
    hint: "국공립·사립 유치원(유치원알리미)",
    // Lucide baby(ISC)
    icon: {
      paths: [
        "M9 12h.01",
        "M15 12h.01",
        "M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5",
        "M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1",
      ],
      strokeWidth: 2,
    },
  },
  hospital: {
    label: "병원",
    color: "#E5281E",
    hint: "병원급 이상",
    // 십자(+)만 있으면 "추가" 단추처럼 보여서(사용자 의견 2026-11-26) 십자가 붙은 건물 모양으로
    icon: {
      paths: [
        "M12 6v4",
        "M14 8h-4",
        "M14 14h-4",
        "M14 18h-4",
        "M18 12h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2",
        "M18 22V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v18",
      ],
      strokeWidth: 2,
    },
  },
  pharmacy: {
    label: "약국",
    color: "#B0287A",
    hint: "약국 전체",
    // Lucide pill(ISC): 알약
    icon: { paths: ["m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z", "m8.5 8.5 7 7"], strokeWidth: 2 },
  },
  park: {
    label: "공원",
    color: "#3E7B27",
    hint: "근린·역사·문화·수변·체육공원 등(어린이공원·소공원 제외)",
    // Lucide tree-deciduous(ISC): 나무
    icon: {
      paths: [
        "M8 19a4 4 0 0 1-2.24-7.32A3.5 3.5 0 0 1 9 6.03V6a3 3 0 1 1 6 0v.04a3.5 3.5 0 0 1 3.24 5.65A4 4 0 0 1 16 19Z",
        "M12 19v3",
      ],
      strokeWidth: 2,
    },
  },
  store: {
    label: "마트",
    color: "#C96A00",
    hint: "대형마트·백화점·시장",
    icon: {
      paths: ["M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"],
      circles: [
        [8, 21, 1],
        [19, 21, 1],
      ],
      strokeWidth: 2,
    },
  },
};

/** 켜진 칩 → API에 보낼 종류 목록(순서 고정: 같은 조합이면 같은 주소가 되어 캐시가 맞는다). */
export function enabledKinds(on: Partial<Record<FacilityKind, boolean>>): FacilityKind[] {
  return FACILITY_KINDS.filter((k) => on[k]);
}

/** 지도 아이콘 이미지 이름. map.addImage 할 때와 레이어에서 고를 때 같은 이름을 쓴다. */
export const facilityImageId = (kind: FacilityKind) => `hm-facility-${kind}`;

/** MapLibre 식: 시설 종류 → 아이콘 이미지 이름. */
export function iconImageExpression(): unknown[] {
  return ["concat", "hm-facility-", ["get", "kind"]];
}

/**
 * 지도용 아이콘 이미지: 색 동그라미 + 흰 테두리 + 흰 선 아이콘. size는 CSS px, ratio는 화면 배율.
 * Canvas가 필요해 브라우저에서만 부른다.
 */
export function drawFacilityIcon(kind: FacilityKind, size = 26, ratio = 2): ImageData {
  const px = size * ratio;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext("2d")!;
  const { color, icon } = FACILITY_STYLE[kind];
  ctx.beginPath();
  ctx.arc(px / 2, px / 2, px / 2 - ratio, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2 * ratio;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  // 아이콘은 지름의 약 58% 크기로 가운데에
  const scale = (px * 0.58) / 24;
  ctx.save();
  ctx.translate((px - 24 * scale) / 2, (px - 24 * scale) / 2);
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = icon.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const d of icon.paths) ctx.stroke(new Path2D(d));
  for (const [cx, cy, r] of icon.circles ?? []) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  return ctx.getImageData(0, 0, px, px);
}
