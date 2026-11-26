import PriceArrow from "@/components/PriceArrow";
import type { TradeRow } from "@/lib/api";
import { formatKrwExact } from "@/lib/colors";

/**
 * 거래 줄 오른쪽: 오르내림 칸 + 거래 금액(지역·단지 패널이 함께 씀, 2026-11-26 공통화).
 * 오르내림 칸은 늘 같은 폭이라 줄마다 화살표·금액 자리가 같다. 폭은 화살표 칩에 꼭 맞게 좁혀
 * 왼쪽 날짜·면적·층이 한 줄에 들어가게 했다(사용자 의견: 말줄임 대신 공간 확보).
 */
export default function TradePrice({ trade: t, muted }: { trade: TradeRow; muted: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <span className="flex w-[3.6rem] justify-start">
        <PriceArrow
          price={t.price_krw}
          prev={t.prev_price_krw}
          prevDate={t.prev_deal_date}
          dealDate={t.deal_date}
          area={t.area_m2}
          floor={t.floor}
          muted={muted}
        />
      </span>
      <span className="w-[6rem] text-right font-semibold tabular-nums">{formatKrwExact(t.price_krw)}</span>
    </span>
  );
}
