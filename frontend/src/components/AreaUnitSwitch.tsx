"use client";

import SegIndicator from "@/components/SegIndicator";
import { type AreaUnit, setAreaUnit, useAreaUnit } from "@/lib/areaUnit";

/** 패널 머리의 [㎡ | 평] 선택(전용면적 기준). 모든 패널이 함께 바뀐다 */
export default function AreaUnitSwitch() {
  const unit = useAreaUnit();
  return (
    <div role="radiogroup" aria-label="면적 단위(전용면적)" title="면적 단위 · 평은 전용면적 기준" className="hm-seg hm-seg-slide flex shrink-0 p-[2px] text-[12px]">
      <SegIndicator watch={unit} />
      {(["m2", "py"] as AreaUnit[]).map((u) => (
        <button
          key={u}
          type="button"
          role="radio"
          aria-checked={unit === u}
          onClick={() => setAreaUnit(u)}
          className="hm-seg-item min-h-7 px-2 font-semibold"
        >
          {u === "m2" ? "㎡" : "평"}
        </button>
      ))}
    </div>
  );
}
