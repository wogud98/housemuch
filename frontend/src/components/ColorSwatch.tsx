"use client";

import { useColorAssist } from "@/lib/colorAssist";
import { redevFill, redevStageNo, regulatedStyle } from "@/lib/mapStyle";
import { type SwatchFill, swatchStyle } from "@/lib/pattern";

/**
 * 범례·지도 표시 단추·구역 카드의 작은 색 칸. 색·무늬는 지도와 같은 lib 값을 쓴다(lib/mapStyle·budgetMap·pattern).
 * 색 구분 돕기(lib/colorAssist)를 켜면 무늬·번호·검은 점선이 함께 보인다.
 */
/** 크기·늘어남은 부르는 쪽 className이 정한다(범례 막대는 flex-1로 늘이고, 낱칸은 크기 고정 + flex-none) */
export function FillSwatch({ fill, className = "" }: { fill: SwatchFill; className?: string }) {
  return <span aria-hidden="true" className={`inline-block ${className}`} style={swatchStyle(fill)} />;
}

/**
 * 정비구역 단계 칸. 색 구분 돕기면 지도처럼 무늬 + 번호(흰 테두리 글자)를 보이려고 조금 크게(16px).
 * compact = 지도 표시 단추 안의 작은 막대(번호 없이 색·무늬만)
 */
export function RedevSwatch({ stageGroup, compact = false }: { stageGroup: string; compact?: boolean }) {
  const assist = useColorAssist();
  const fill = redevFill(stageGroup, assist);
  if (compact) return <FillSwatch fill={fill} className="h-2.5 w-full rounded-[1px]" />;
  const no = assist ? redevStageNo(stageGroup) : 0;
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-sm ${assist ? "size-4 ring-1 ring-black" : "size-2.5"}`}
      style={swatchStyle(fill)}
    >
      {no > 0 && (
        <span className="text-[10px] font-bold leading-none text-black [text-shadow:0_0_2px_#fff,0_0_2px_#fff,0_0_1px_#fff]">
          {no}
        </span>
      )}
    </span>
  );
}

/** 대출 규제지역 선(흰 테두리 + 점선). 지도와 같은 굵기·점선 간격(px) */
export function RegulatedSwatch({ length = 20 }: { length?: number }) {
  const st = regulatedStyle(useColorAssist());
  const h = st.casing.width;
  return (
    <svg aria-hidden="true" width={length} height={h} viewBox={`0 0 ${length} ${h}`} className="flex-none">
      <line x1={0} y1={h / 2} x2={length} y2={h / 2} stroke={st.casing.color} strokeOpacity={st.casing.opacity} strokeWidth={h} />
      <line x1={0} y1={h / 2} x2={length} y2={h / 2} stroke={st.color} strokeWidth={st.width} strokeDasharray={st.dash.join(" ")} />
    </svg>
  );
}
