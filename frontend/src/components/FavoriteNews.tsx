import { PixelArrow } from "@/components/PriceArrow";

/**
 * 즐겨찾기 새 소식 표시(사용자 승인 2026-11-27): 마지막으로 본 뒤 들어온 거래(NEW)와 그중 신고가.
 * 오르내림 칩과 같은 픽셀 테마: NEW는 사이트 커서 색(형광 연두)에 진한 테두리·블록 그림자, 신고가는 빨간 칩에 픽셀 위 화살표.
 * 개수가 2 이상이면 숫자를 붙인다. 아무것도 없으면 그리지 않는다.
 */
export default function FavoriteNews({ newTrades, newHighs }: { newTrades: number; newHighs: number }) {
  if (newTrades === 0) return null;
  const label = `새 거래 ${newTrades}건${newHighs > 0 ? `, 그중 신고가 ${newHighs}건` : ""}`;
  return (
    <span className="flex flex-none items-center gap-1" role="img" aria-label={label} title={label}>
      <span className="border border-[#1d1d1f] bg-[#c2ff2e] px-1 text-[10px] font-extrabold leading-[14px] tracking-[0.04em] text-[#1d1d1f] shadow-[1px_1px_0_#2c2c2e]">
        NEW{newTrades > 1 && <span className="ml-0.5 tabular-nums">{newTrades}</span>}
      </span>
      {newHighs > 0 && (
        <span className="flex items-center gap-px rounded bg-[rgba(255,59,48,0.12)] py-px pl-0.5 pr-1 text-[10px] font-bold leading-[14px] text-[#c4001a]">
          <PixelArrow dir="up" px={9} />
          신고가{newHighs > 1 && <span className="ml-0.5 tabular-nums">{newHighs}</span>}
        </span>
      )}
    </span>
  );
}
