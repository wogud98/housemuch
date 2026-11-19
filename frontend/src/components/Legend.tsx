import type { MapStats } from "@/lib/api";
import { formatKrw, NO_DATA_STRIPE, perPyeong, PRICE_RAMP } from "@/lib/colors";
import { LEVEL_LABEL } from "@/lib/levels";

/** 단계 경계값을 사람이 읽는 단위로: ㎡당 가격은 평당(만 원), 단독·다가구는 거래가(억·만). */
function label(value: number, metric: MapStats["metric"]): string {
  return metric === "median_per_m2" ? formatKrw(perPyeong(value)) : formatKrw(value);
}

function ymLabel(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(4))}월`;
}

export default function Legend({ stats }: { stats: MapStats | null }) {
  if (!stats) return null;
  const { breaks, metric } = stats;
  const unit = metric === "median_per_m2" ? "평당 중위가" : "거래가 중위값";

  return (
    <section
      aria-label="범례"
      className="rounded-lg bg-white/95 text-neutral-900 px-3 py-2 text-xs shadow-md ring-1 ring-black/5"
    >
      <p className="font-medium">
        {LEVEL_LABEL[stats.level]} {unit}
      </p>
      <div className="mt-1.5 flex h-2.5 w-52 overflow-hidden rounded-sm" aria-hidden="true">
        {PRICE_RAMP.map((c) => (
          <span key={c} className="flex-1" style={{ background: c }} />
        ))}
      </div>
      {breaks.length > 0 && (
        <div className="mt-1 flex w-52 justify-between tabular-nums text-neutral-600">
          <span>{label(breaks[0], metric)} 미만</span>
          <span>{label(breaks[breaks.length - 1], metric)} 이상</span>
        </div>
      )}
      <p className="mt-1.5 flex items-center gap-1.5 text-neutral-600">
        <span
          className="inline-block size-2.5 rounded-sm ring-1 ring-neutral-300"
          style={{ background: `repeating-linear-gradient(135deg, ${NO_DATA_STRIPE} 0 1px, transparent 1px 4px)` }}
          aria-hidden="true"
        />
        거래가 적어 표시하지 않음
      </p>
      <p className="mt-1 text-[11px] text-neutral-500">
        {ymLabel(stats.base_ym)} 기준 · 국토교통부 실거래가
      </p>
    </section>
  );
}
