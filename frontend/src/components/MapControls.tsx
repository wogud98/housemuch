"use client";

export interface MapView {
  priceStrength: number; // 시세 색 진하기 0~1
  subway: boolean; // 지하철·광역철도 노선(호선별 색)과 역
  buildings3d: boolean; // 3D 건물 하이브리드(확대하면 자동으로 기울임)
}

/** 지도 보기 설정: 시세 색 진하기, 지하철, 3D 건물. 화면 오른쪽 아래. */
export default function MapControls({ value, onChange }: { value: MapView; onChange: (v: MapView) => void }) {
  const set = (patch: Partial<MapView>) => onChange({ ...value, ...patch });
  return (
    <section
      aria-label="지도 보기"
      className="flex w-56 flex-col gap-3 rounded-lg bg-white/95 p-3 text-xs text-neutral-900 shadow-md ring-1 ring-black/5"
    >
      <label className="flex flex-col gap-1">
        <span className="flex justify-between">
          <span>시세 색</span>
          <span className="tabular-nums text-neutral-500">
            {value.priceStrength === 0 ? "끔" : `${Math.round(value.priceStrength * 100)}%`}
          </span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={10}
          value={Math.round(value.priceStrength * 100)}
          onChange={(e) => set({ priceStrength: Number(e.target.value) / 100 })}
          className="accent-neutral-900"
        />
      </label>
      <div className="flex gap-2">
        <label className="flex flex-1 cursor-pointer items-center gap-1.5">
          <input type="checkbox" checked={value.subway} onChange={(e) => set({ subway: e.target.checked })} className="accent-neutral-900" />
          지하철
        </label>
        <label className="flex flex-1 cursor-pointer items-center gap-1.5">
          <input type="checkbox" checked={value.buildings3d} onChange={(e) => set({ buildings3d: e.target.checked })} className="accent-neutral-900" />
          3D 건물
        </label>
      </div>
      {value.buildings3d && (
        <p className="text-[11px] leading-snug text-neutral-500">확대하면 자동으로 3D가 됩니다. 오른쪽 버튼으로 끌면 각도를 바꿀 수 있습니다.</p>
      )}
    </section>
  );
}
