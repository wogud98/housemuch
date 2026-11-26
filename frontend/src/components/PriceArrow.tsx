import Popover from "@/components/Popover";
import { formatKrw, formatKrwExact } from "@/lib/colors";
import { type PriceChange, priceChange } from "@/lib/priceChange";

/**
 * 같은 단지·면적·층 앞 거래 대비 오르내림(사용자 요청 2026-11-26). 오르면 빨강 ▲, 내리면 파랑 ▼(국내 시세 표기 관례).
 * 로고 테마: 픽셀 화살표 + 진한 테두리 + 블록 그림자. 변화가 클수록 화살표가 커지고(3%·10% 기준), 10% 이상은 두 겹에 살짝 튄다.
 * 앞 거래가 없으면(같은 조건 거래가 하나뿐) 아무것도 그리지 않는다.
 */
const ARROW = [
  // 9×8 칸 위쪽 화살표(# 테두리, o 채움): 머리를 크게(5줄), 기둥은 짧게(2줄) — 화살표로 바로 읽히게(2026-11-26)
  "....#....",
  "...#o#...",
  "..#ooo#..",
  ".#ooooo#.",
  "#ooooooo#",
  "###ooo###",
  "..#ooo#..",
  "..#####..",
];
// 가장 작은 변화(3% 미만)도 눈에 띄게 14px부터(사용자 의견 2026-11-26: 1.5% 화살표가 너무 작음)
const SIZE = { flat: 12, small: 14, mid: 16, big: 18 } as const;

function PixelArrow({ c, px }: { c: PriceChange; px: number }) {
  const fill = c.dir === "up" ? "#ff3b30" : "#0a84ff";
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 9 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`hm-arrow-3d flex-none ${c.dir === "down" ? "rotate-180" : ""}`}
    >
      {ARROW.flatMap((row, y) =>
        [...row].map((ch, x) =>
          ch === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={ch === "#" ? "#1d1d1f" : fill} />,
        ),
      )}
    </svg>
  );
}

export default function PriceArrow({
  price,
  prev,
  prevDate,
  dealDate,
  area,
  floor,
}: {
  price: number;
  prev?: number | null;
  prevDate?: string | null;
  dealDate?: string; // 근거 상자에 쓰는 이 거래의 날짜·면적·층
  area?: number | null;
  floor?: number | null;
}) {
  const c = priceChange(price, prev);
  if (!c || prev == null) return null;
  const when = prevDate ? `${prevDate.slice(2, 7).replace("-", ".")} ` : "";
  const label =
    c.dir === "flat"
      ? `같은 면적·층 앞 거래(${when}${formatKrw(prev)})와 같음. 눌러서 근거 보기`
      : `같은 면적·층 앞 거래(${when}${formatKrw(prev)}) 대비 ${c.pct}% ${c.dir === "up" ? "상승" : "하락"}. 눌러서 근거 보기`;
  // 색 배경 칩으로 감싸 한눈에(오름 빨강·내림 파랑)
  const color =
    c.dir === "up"
      ? "bg-[rgba(255,59,48,0.12)] text-[#c4001a]"
      : c.dir === "down"
        ? "bg-[rgba(10,132,255,0.12)] text-[#0050a8]"
        : "bg-[rgba(118,118,128,0.12)] text-[#6e6e73]";
  const chip = (
    <span className={`flex items-center gap-1 rounded-md py-0.5 pl-0.5 pr-1.5 ${color}`}>
      {/* 화살표는 늘 같은 폭(18px) 칸 가운데: 줄마다 화살표 자리가 같다 */}
      <span className={`flex w-[18px] flex-none flex-col items-center leading-none ${c.tier === "big" ? "hm-arrow-hop" : ""}`}>
        {c.dir === "flat" ? (
          <span className="text-[12px] font-bold">=</span>
        ) : (
          <>
            <PixelArrow c={c} px={SIZE[c.tier]} />
            {c.tier === "big" && (
              <span className="-mt-2">
                <PixelArrow c={c} px={SIZE[c.tier]} />
              </span>
            )}
          </>
        )}
      </span>
      <span className={`tabular-nums font-bold ${c.tier === "big" ? "text-[13px]" : "text-[12px]"}`}>{c.pct}%</span>
    </span>
  );
  // 누르면 근거(같은 조건의 바로 앞 거래와 계산)를 보여 준다(사용자 요청 2026-11-26)
  const unit = [area != null ? `${Math.round(area)}㎡` : null, floor != null ? `${floor}층` : null].filter(Boolean).join(" · ");
  const diff = price - prev;
  const fmt = (d?: string | null) => (d ? d.replaceAll("-", ".") : "");
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
  return (
    <Popover
      label={label}
      trigger={chip}
      triggerClassName="rounded-md outline-none transition-transform duration-150 hover:scale-105 focus-visible:ring-2 focus-visible:ring-[#0a84ff]"
    >
      <span className="block text-[13px] font-semibold">오르내림 근거</span>
      <span className="mt-1 block text-[12px] text-[#6e6e73]">같은 단지{unit ? ` · ${unit}` : ""}의 바로 앞 거래와 비교합니다.</span>
      <span className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px] tabular-nums">
        <span className="text-[#6e6e73]">앞 거래</span>
        <span>
          {fmt(prevDate)} · <b className="font-semibold">{formatKrwExact(prev)}</b>
        </span>
        <span className="text-[#6e6e73]">이 거래</span>
        <span>
          {fmt(dealDate)} · <b className="font-semibold">{formatKrwExact(price)}</b>
        </span>
        <span className="text-[#6e6e73]">차이</span>
        <span className={`font-semibold ${c.dir === "up" ? "text-[#c4001a]" : c.dir === "down" ? "text-[#0050a8]" : ""}`}>
          {sign}
          {formatKrwExact(Math.abs(diff))} ({sign}
          {c.pct}%)
        </span>
      </span>
      <span className="mt-2 block text-[11px] text-[#6e6e73]">같은 면적·층이라도 동·향·수리 상태와 거래 시점에 따라 가격이 다를 수 있습니다.</span>
    </Popover>
  );
}
