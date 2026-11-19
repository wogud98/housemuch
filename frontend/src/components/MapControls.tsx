"use client";

import { BASEMAPS, type BasemapKey } from "@/lib/mapStyle";

export interface MapView {
  basemap: BasemapKey;
  priceStrength: number; // 시세 색 진하기 0~1
  transit: boolean; // 지하철·철도 노선과 역 강조
  buildings3d: boolean; // 3D 건물(지도를 기울여 보여 줌)
}

/** 지도 보기 설정: 배경 지도, 시세 색 진하기, 교통, 3D 건물. 화면 오른쪽 아래. */
export default function MapControls({ value, onChange }: { value: MapView; onChange: (v: MapView) => void }) {
  const set = (patch: Partial<MapView>) => onChange({ ...value, ...patch });
  return (
    <section
      aria-label="지도 보기"
      className="flex w-56 flex-col gap-3 rounded-lg bg-white/95 p-3 text-xs text-neutral-900 shadow-md ring-1 ring-black/5"
    >
      <fieldset className="flex gap-1 rounded-md bg-neutral-100 p-0.5">
        <legend className="sr-only">배경 지도</legend>
        {(Object.keys(BASEMAPS) as BasemapKey[]).map((key) => (
          <label
            key={key}
            className="flex-1 cursor-pointer rounded px-2 py-1 text-center has-[:checked]:bg-white has-[:checked]:font-medium has-[:checked]:shadow-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-orange-500"
          >
            <input
              type="radio"
              name="basemap"
              value={key}
              checked={value.basemap === key}
              onChange={() => set({ basemap: key })}
              className="sr-only"
            />
            {BASEMAPS[key].label}
          </label>
        ))}
      </fieldset>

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
          <input type="checkbox" checked={value.transit} onChange={(e) => set({ transit: e.target.checked })} className="accent-neutral-900" />
          지하철·철도
        </label>
        <label className="flex flex-1 cursor-pointer items-center gap-1.5">
          <input type="checkbox" checked={value.buildings3d} onChange={(e) => set({ buildings3d: e.target.checked })} className="accent-neutral-900" />
          3D 건물
        </label>
      </div>
      {value.buildings3d && <p className="text-[11px] text-neutral-500">오른쪽 버튼으로 끌면 지도를 기울이고 돌릴 수 있습니다.</p>}
    </section>
  );
}
