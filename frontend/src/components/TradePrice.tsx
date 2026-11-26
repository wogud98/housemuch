import PriceArrow from "@/components/PriceArrow";
import type { TradeRow } from "@/lib/api";
import { formatKrwExact } from "@/lib/colors";

/**
 * 거래 줄 오른쪽: 거래 금액과, 금액 끝("만") 오른쪽 위의 작은 오르내림 표시(지역·단지 패널 공통, 사용자 결정 2026-11-26).
 * 오르내림 표시 자리(오른쪽 2.8rem)는 표시가 없는 줄에도 늘 비워 둬서 줄마다 금액 끝이 같은 자리에 온다.
 */
export default function TradePrice({ trade: t, muted }: { trade: TradeRow; muted: boolean }) {
  return (
    <span className="relative shrink-0 whitespace-nowrap pr-[2.8rem] text-right font-semibold tabular-nums">
      {formatKrwExact(t.price_krw)}
      <span className="absolute -top-1.5 right-0 flex w-[2.7rem] justify-start">
        <PriceArrow
          price={t.price_krw}
          prev={t.prev_price_krw}
          prevDate={t.prev_deal_date}
          dealDate={t.deal_date}
          area={t.area_m2}
          floor={t.floor}
          muted={muted}
          compact
        />
      </span>
    </span>
  );
}
