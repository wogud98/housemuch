import type { MapMetric, MapStats } from "@/lib/api";
import { RedevSwatch, RegulatedSwatch } from "@/components/ColorSwatch";
import Term from "@/components/Term";
import {
  type ColorScope,
  formatKrw,
  perPyeong,
} from "@/lib/colors";
import { LEVEL_LABEL } from "@/lib/levels";
import { REDEV_STAGES, REDEV_UNKNOWN } from "@/lib/mapStyle";

/** 단계 경계값을 사람이 읽는 단위로: ㎡당 가격은 평당(만 원), 단독·다가구는 거래가(억·만). */
function label(value: number, metric: MapStats["metric"]): string {
  return metric === "median_per_m2"
    ? formatKrw(perPyeong(value))
    : formatKrw(value);
}

function ymLabel(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(4))}월`;
}

/**
 * 범례. scale = 지도가 지금 실제로 쓰는 경계값. 색 기준은 늘 "보이는 지역"(전국 토글은 확대 단계마다 비교 대상이 바뀌어
 * 의미가 약해 없앴다, 사용자 결정 2026-11-24). 보이는 지역이 너무 적으면 전국 기준으로 대신 칠하고 그 사실을 적는다.
 * 보이는 지역 기준이면 화면을 옮길 때마다 같은 색이 뜻하는 가격이 바뀌므로 그 사실을 함께 적는다.
 */
export default function Legend({
  stats,
  scale,
  ramp,
  regulated = false,
  redevelopment = false,
  collapsed,
  onCollapsedChange,
  onMetricChange,
}: {
  stats: MapStats | null;
  // 거래가 ↔ 평당가 바꾸기(단독·다가구는 면적이 없어 거래가만, 그때는 없음)
  onMetricChange?: (metric: MapMetric) => void;
  scale: { breaks: number[]; scope: ColorScope } | null;
  ramp: readonly string[];
  regulated?: boolean; // 대출 규제지역 테두리를 그리고 있으면 범례에도
  redevelopment?: boolean; // 재개발·재건축 구역을 그리고 있으면 단계별 색
  // 접힘 상태는 KoreaMap이 가진다(시세·예산 범례가 같은 상태를 쓰고, 사용자가 접은 것은 패널 열고 닫아도 유지, lib/autoCollapse)
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}) {
  if (!stats) return null;
  if (collapsed) {
    // 접혀 있어도 거래가·평당가는 고를 수 있게(사용자 요청 2026-12-01)
    return (
      <div className="hm-glass flex min-h-11 items-center gap-1 rounded-xl pr-1.5">
        <button
          type="button"
          onClick={() => onCollapsedChange(false)}
          aria-expanded={false}
          aria-label="범례 펼치기(색이 진할수록 시세가 높음)"
          title="범례 펼치기"
          className="flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-[12px] font-semibold text-[#1d1d1f]"
        >
          {/* 접혀 있어도 색이 가격을 뜻한다는 걸 알 수 있게 양 끝에 Low·High(사용자 요청 2026-11-26) */}
          <span className="text-[#6e6e73]">Low</span>
          <span className="flex h-3 w-16 gap-[2px] overflow-hidden rounded-[3px]" aria-hidden="true">
            {ramp.map((c) => (
              <span key={c} className="flex-1" style={{ background: c }} />
            ))}
          </span>
          <span>High</span>
        </button>
        {onMetricChange && <MetricToggle metric={stats.metric} onChange={onMetricChange} compact />}
      </div>
    );
  }
  const { metric } = stats;
  const breaks = scale?.breaks ?? stats.breaks;
  const fellBack = scale?.scope === "nation";
  const unit = metric === "median_per_m2" ? "평당 중위가" : "거래가 중위값";

  return (
    <section
      aria-label="범례"
      className="hm-glass w-[20rem] rounded-2xl px-4 py-3 text-xs text-[#1d1d1f]"
    >
      {/* 머리 줄 전체가 접기 단추(지도 설정 창처럼 어디를 눌러도 됨, 2026-11-26) */}
      <button
        type="button"
        onClick={() => onCollapsedChange(true)}
        aria-expanded={true}
        aria-label={`범례 접기 · ${LEVEL_LABEL[stats.level]} ${unit}`}
        className="group -mx-1 -my-1 flex w-[calc(100%+0.5rem)] items-center justify-between gap-3 rounded-lg px-1 py-1 text-left hover:bg-[rgba(118,118,128,0.08)]"
      >
        <span className="text-[13px] font-semibold">
          {LEVEL_LABEL[stats.level]} {unit}
        </span>
        <span className="grid size-6 place-items-center rounded-full text-[#6e6e73] group-hover:text-[#1d1d1f]" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>
      {onMetricChange && <MetricToggle metric={metric} onChange={onMetricChange} />}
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
        <span aria-hidden="true" className="inline-block size-2.5 rounded-sm ring-1 ring-neutral-300" />
        거래가 적은 곳은 색을 칠하지 않음
      </p>
      {redevelopment && (
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#3a3a3c]">
          <span>재개발·재건축</span>
          {REDEV_STAGES.map((s) => (
            <span key={s.key} className="flex items-center gap-1">
              <RedevSwatch stageGroup={s.key} />
              {s.label}
            </span>
          ))}
          <span className="flex items-center gap-1">
            <RedevSwatch stageGroup={REDEV_UNKNOWN.key} />
            {REDEV_UNKNOWN.label}
          </span>
        </p>
      )}
      {regulated && (
        <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[#3a3a3c]">
          <RegulatedSwatch />
          <Term k="regulated">대출 규제지역</Term>
        </p>
      )}
      <p className="mt-1 text-[12px] text-[#6e6e73]">
        {fellBack ? "보이는 지역이 적어 전국 기준으로 칠했습니다" : "지금 보이는 지역끼리 비교한 색입니다"}
      </p>
      <p className="mt-0.5 text-[11px] text-[#6e6e73]">
        {ymLabel(stats.base_ym)} 기준 · 국토교통부 실거래가
      </p>
    </section>
  );
}

const METRIC_CHOICES = [
  ["median_price_krw", "거래가"],
  ["median_per_m2", "평당가"],
] as const;

/**
 * 지도 가격 기준 고르기(거래가·평당가, 사용자 피드백 2026-12-01). 켜진 칸은 서버가 실제로 준 대표값(stats.metric)을 따른다:
 * 화면에 보이는 색이 무엇 기준인지와 어긋나지 않게. compact: 접힌 범례 옆 작은 모양
 */
function MetricToggle({
  metric,
  onChange,
  compact = false,
}: {
  metric: MapMetric;
  onChange: (metric: MapMetric) => void;
  compact?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="지도 가격 기준"
      className={`flex gap-0.5 rounded-lg bg-[rgba(118,118,128,0.12)] p-[2px] text-[12px] ${compact ? "" : "mt-2"}`}
    >
      {METRIC_CHOICES.map(([m, name]) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={metric === m}
          onClick={() => onChange(m)}
          className={`${compact ? "px-2" : "flex-1"} rounded-md py-1 font-semibold ${metric === m ? "bg-white text-[#1d1d1f] shadow-sm" : "text-[#6e6e73] hover:text-[#1d1d1f]"}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
