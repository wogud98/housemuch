import type { MapStats, RegionValue } from "@/lib/api";
import { formatKrw, perPyeong } from "@/lib/colors";

export interface SelectedRegion {
  code: string;
  name: string;
  stat: RegionValue | undefined;
  metric: MapStats["metric"];
}

/** 지역을 누르면 아래에 뜨는 정보 카드. 상세 패널·추이 그래프는 T-006에서 만든다. */
export default function RegionCard({ region, onClose }: { region: SelectedRegion; onClose: () => void }) {
  const { stat, metric } = region;
  return (
    <section
      aria-live="polite"
      className="w-full max-w-sm rounded-xl bg-white/95 text-neutral-900 p-4 shadow-lg ring-1 ring-black/5"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold">{region.name}</h2>
        <button
          type="button"
          onClick={onClose}
          className="-m-1 rounded p-1 text-neutral-500 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-orange-500"
          aria-label="닫기"
        >
          ✕
        </button>
      </div>
      {stat?.value != null ? (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm tabular-nums">
          {metric === "median_per_m2" ? (
            <>
              <dt className="text-neutral-500">평당 중위가</dt>
              <dd className="font-semibold">{formatKrw(perPyeong(stat.value))}</dd>
              <dt className="text-neutral-500">㎡당</dt>
              <dd>{formatKrw(stat.value)}</dd>
            </>
          ) : (
            <>
              <dt className="text-neutral-500">거래가 중위값</dt>
              <dd className="font-semibold">{formatKrw(stat.value)}</dd>
            </>
          )}
          <dt className="text-neutral-500">거래</dt>
          <dd>
            최근 {stat.period_months}개월 {stat.n.toLocaleString("ko-KR")}건
          </dd>
        </dl>
      ) : (
        <p className="mt-2 text-sm text-neutral-600">
          거래가 적어 대표 시세를 계산하지 않았습니다{stat ? ` (최근 12개월 ${stat.n}건)` : ""}.
        </p>
      )}
      {stat?.high_dispersion && (
        <p className="mt-2 text-xs text-orange-700">
          이 지역은 거래 가격 차이가 큽니다. 대표값만으로 판단하지 마세요.
        </p>
      )}
    </section>
  );
}
