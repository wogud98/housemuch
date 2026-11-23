import type { MapStats } from "@/lib/api";
import SegIndicator from "@/components/SegIndicator";
import Term from "@/components/Term";
import {
  type ColorScope,
  formatKrw,
  NO_DATA_STRIPE,
  perPyeong,
} from "@/lib/colors";
import { LEVEL_LABEL } from "@/lib/levels";
import { REDEV_STAGES } from "@/lib/mapStyle";

/** 단계 경계값을 사람이 읽는 단위로: ㎡당 가격은 평당(만 원), 단독·다가구는 거래가(억·만). */
function label(value: number, metric: MapStats["metric"]): string {
  return metric === "median_per_m2"
    ? formatKrw(perPyeong(value))
    : formatKrw(value);
}

function ymLabel(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(4))}월`;
}

const SCOPES: { value: ColorScope; label: string }[] = [
  { value: "view", label: "보이는 지역" },
  { value: "nation", label: "전국" },
];

/**
 * 범례. scale = 지도가 지금 실제로 쓰는 경계값과 기준(보이는 지역/전국).
 * 보이는 지역 기준이면 화면을 옮길 때마다 같은 색이 뜻하는 가격이 바뀌므로 그 사실을 함께 적는다.
 */
export default function Legend({
  stats,
  scale,
  requested,
  onScopeChange,
  ramp,
  regulated = false,
  redevelopment = false,
}: {
  stats: MapStats | null;
  scale: { breaks: number[]; scope: ColorScope } | null;
  requested: ColorScope;
  onScopeChange: (s: ColorScope) => void;
  ramp: readonly string[];
  regulated?: boolean; // 대출 규제지역 테두리를 그리고 있으면 범례에도
  redevelopment?: boolean; // 재개발·재건축 구역을 그리고 있으면 단계별 색
}) {
  if (!stats) return null;
  const { metric } = stats;
  const breaks = scale?.breaks ?? stats.breaks;
  const fellBack = requested === "view" && scale?.scope === "nation";
  const unit = metric === "median_per_m2" ? "평당 중위가" : "거래가 중위값";

  return (
    <section
      aria-label="범례"
      className="hm-glass w-[20rem] rounded-2xl px-4 py-3 text-xs text-[#1d1d1f]"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-semibold">
          {LEVEL_LABEL[stats.level]} {unit}
        </p>
        <div role="radiogroup" aria-label="색 기준" className="hm-seg hm-seg-slide">
          <SegIndicator watch={requested} />
          {SCOPES.map((s) => (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={requested === s.value}
              onClick={() => onScopeChange(s.value)}
              data-label={s.label}
              className="hm-seg-item px-2.5 py-1 text-[12px]"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div
        className="mt-2 flex h-3 w-full gap-[2px] overflow-hidden rounded-[4px]"
        aria-hidden="true"
      >
        {ramp.map((c) => (
          <span key={c} className="flex-1" style={{ background: c }} />
        ))}
      </div>
      {breaks.length > 0 && (
        <div className="mt-1 flex w-full justify-between text-[12px] tabular-nums text-[#3a3a3c]">
          <span>{label(breaks[0], metric)} 미만</span>
          <span>{label(breaks[breaks.length - 1], metric)} 이상</span>
        </div>
      )}
      <p className="mt-2 flex items-center gap-1.5 text-[12px] text-[#3a3a3c]">
        <span
          className="inline-block size-2.5 rounded-sm ring-1 ring-neutral-300"
          style={{
            background: `repeating-linear-gradient(135deg, ${NO_DATA_STRIPE} 0 1px, transparent 1px 4px)`,
          }}
          aria-hidden="true"
        />
        거래가 적어 표시하지 않음
      </p>
      {redevelopment && (
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#3a3a3c]">
          <span>재개발·재건축</span>
          {REDEV_STAGES.map((s) => (
            <span key={s.key} className="flex items-center gap-1">
              <span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </p>
      )}
      {regulated && (
        <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[#3a3a3c]">
          <span aria-hidden="true" className="inline-block h-0 w-2.5 border-t-2 border-dashed border-[#5856d6]" />
          <Term k="regulated">대출 규제지역</Term>
        </p>
      )}
      <p className="mt-1 text-[12px] text-[#6e6e73]">
        {fellBack
          ? "보이는 지역이 적어 전국 기준으로 칠했습니다"
          : requested === "view"
            ? "지금 보이는 지역끼리 비교한 색입니다"
            : "전국 지역끼리 비교한 색입니다"}
      </p>
      <p className="mt-0.5 text-[11px] text-[#6e6e73]">
        {ymLabel(stats.base_ym)} 기준 · 국토교통부 실거래가
      </p>
    </section>
  );
}
