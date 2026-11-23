import type { FacilityKind } from "@/lib/api";
import { FACILITY_STYLE } from "@/lib/facilities";

/** 칩·범례용 시설 아이콘(SVG). 지도 아이콘(drawFacilityIcon)과 같은 모양이다. */
export default function FacilityIcon({ kind, size = 16, color = "currentColor" }: { kind: FacilityKind; size?: number; color?: string }) {
  const { icon } = FACILITY_STYLE[kind];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={icon.strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icon.paths.map((d) => (
        <path key={d} d={d} />
      ))}
      {icon.circles?.map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={color} />
      ))}
    </svg>
  );
}
