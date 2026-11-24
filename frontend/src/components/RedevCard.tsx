"use client";

import { REDEV_STAGES, REDEV_UNKNOWN } from "@/lib/mapStyle";

export interface RedevZone {
  name: string;
  kind: string;
  category: string;
  stage: string;
  stage_group: string;
  stage_label: string;
  area_m2: number;
  updated: string; // 서울: 자료 갱신일, 서울 밖: 고시일(없으면 빈칸)
  source?: string; // "seoulplan" | "vworld" (예전 타일에는 없음 = 서울플랜+)
}

/** 정비구역을 누르면 뜨는 작은 카드. 원자료는 법적 효력이 없는 참고자료라는 안내를 꼭 붙인다(서울시 고지). */
export default function RedevCard({ zone, onClose }: { zone: RedevZone; onClose: () => void }) {
  const national = zone.source === "vworld";
  const color = national
    ? REDEV_UNKNOWN.color
    : (REDEV_STAGES.find((s) => s.key === zone.stage_group)?.color ?? "#8e8e93");
  return (
    <section aria-label="정비구역" className="hm-glass w-[20rem] rounded-2xl p-4 text-[13px] text-[#1d1d1f]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] text-[#6e6e73]">
            {zone.category} · {zone.kind}
          </p>
          <h3 className="truncate text-[17px] font-semibold">{zone.name}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="grid size-[26px] shrink-0 place-items-center rounded-full bg-[rgba(118,118,128,0.14)] text-[#6e6e73]"
        >
          ×
        </button>
      </div>
      <dl className="mt-2 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-y-1">
        <dt className="text-[#6e6e73]">추진 단계</dt>
        <dd className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: color }} />
          {zone.stage_label}
          {zone.stage && <span className="text-[#6e6e73]">({zone.stage})</span>}
        </dd>
        <dt className="text-[#6e6e73]">면적</dt>
        <dd className="tabular-nums">
          {zone.area_m2.toLocaleString("ko-KR")}㎡ (약 {Math.round(zone.area_m2 / 3.3058).toLocaleString("ko-KR")}평)
        </dd>
        {zone.updated && (
          <>
            <dt className="text-[#6e6e73]">{national ? "고시일" : "갱신"}</dt>
            <dd className="tabular-nums">{zone.updated}</dd>
          </>
        )}
      </dl>
      <p className="mt-2 flex flex-col text-[11px] leading-snug text-[#6e6e73]">
        {national ? (
          <>
            <span>출처: 국토교통부 연속주제도(브이월드), 2026년 11월판.</span>
            <span>추진 단계는 자료에 없어 표시하지 않습니다.</span>
            <span>유형은 구역 이름으로 짐작한 것입니다.</span>
          </>
        ) : (
          <>
            <span>출처: 서울특별시 도시계획사업(서울플랜+), 2026년 9월판.</span>
            <span>법적 효력이 없는 참고자료입니다.</span>
          </>
        )}
        <span>실제 구역·단계와 다를 수 있습니다.</span>
      </p>
    </section>
  );
}
