/**
 * 생활 시설 칩·마커 모양 (T-010). 지도에서는 색 동그라미 안에 한 글자(학·병·마)로 구분한다.
 * 색만으로 구분하지 않도록 글자를 함께 쓴다(색각 이상 사용자 배려).
 * 시세 색(주황~빨강)과 겹치지 않는 파랑·초록·보라를 골랐다.
 */
import type { FacilityKind } from "@/lib/api";

export const FACILITY_KINDS: readonly FacilityKind[] = [
  "school",
  "hospital",
  "store",
];

export const FACILITY_STYLE: Record<
  FacilityKind,
  { label: string; glyph: string; color: string; hint: string }
> = {
  school: { label: "학교", glyph: "학", color: "#2563eb", hint: "초·중·고" },
  hospital: {
    label: "병원",
    glyph: "병",
    color: "#059669",
    hint: "병원급 이상",
  },
  store: {
    label: "마트",
    glyph: "마",
    color: "#7c3aed",
    hint: "대형마트·백화점·시장",
  },
};

/** 켜진 칩 → API에 보낼 종류 목록(순서 고정: 같은 조합이면 같은 주소가 되어 캐시가 맞는다). */
export function enabledKinds(
  on: Partial<Record<FacilityKind, boolean>>,
): FacilityKind[] {
  return FACILITY_KINDS.filter((k) => on[k]);
}

/** MapLibre 식: 종류별 색. */
export function kindExpression(field: "color" | "glyph"): unknown[] {
  return [
    "match",
    ["get", "kind"],
    ...FACILITY_KINDS.flatMap((k) => [k, FACILITY_STYLE[k][field]]),
    field === "color" ? "#525252" : "?",
  ];
}
