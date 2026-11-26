import Popover from "@/components/Popover";
import { formatKrw, formatKrwExact } from "@/lib/colors";
import { gapLabel, type PriceChange, priceChange } from "@/lib/priceChange";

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
/** 칸 그림 → 한 개의 path(칸마다 rect를 그리면 거래가 많은 단지에서 화면 요소가 수만 개가 됨) */
function cellsPath(ch: string): string {
  return ARROW.flatMap((row, y) => [...row].map((c, x) => (c === ch ? `M${x} ${y}h1v1h-1z` : ""))).join("");
}
const OUTLINE_PATH = cellsPath("#");
const FILL_PATH = cellsPath("o");
// 칸에 꼭 맞게(거래 줄 오른쪽 3.6rem): 모두 14px, 큰 변화(10%+)는 두 겹으로 강조(2026-11-26)
const SIZE = { flat: 14, small: 14, mid: 14, big: 14 } as const;

function PixelArrow({ c, px, muted = false }: { c: PriceChange; px: number; muted?: boolean }) {
  const fill = muted ? "#aeaeb2" : c.dir === "up" ? "#ff3b30" : "#0a84ff";
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 9 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`hm-arrow-3d flex-none ${c.dir === "down" ? "rotate-180" : ""}`}
    >
      <path d={OUTLINE_PATH} fill="#1d1d1f" />
      <path d={FILL_PATH} fill={fill} />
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
  muted = false,
  compact = false,
}: {
  price: number;
  prev?: number | null;
  prevDate?: string | null;
  dealDate?: string; // 근거 상자에 쓰는 이 거래의 날짜·면적·층
  area?: number | null;
  floor?: number | null;
  muted?: boolean; // 같은 단지·면적·층에서 가장 최근 거래가 아니면 회색(사용자 결정 2026-11-26)
  compact?: boolean; // 금액 오른쪽 위에 붙는 작은 표시(거래 줄, 2026-11-26)
}) {
  const c = priceChange(price, prev);
  // 0%는 아예 표시하지 않는다(사용자 결정 2026-11-26)
  if (!c || prev == null || c.dir === "flat") return null;
  const when = prevDate ? `${prevDate.slice(2, 7).replace("-", ".")} ` : "";
  const where = [area != null ? `${Math.round(area)}㎡` : null, floor != null ? `${floor}층` : null].filter(Boolean).join(" ") + " ";
  const label = `같은 단지 ${where}앞 거래(${when}${formatKrw(prev)}) 대비 ${c.pct}% ${c.dir === "up" ? "상승" : "하락"}. 눌러서 근거 보기`;
  // 색 배경 칩으로 감싸 한눈에(오름 빨강·내림 파랑)
  const color = muted
    ? "bg-[rgba(118,118,128,0.1)] text-[#8e8e93]"
    : c.dir === "up"
      ? "bg-[rgba(255,59,48,0.12)] text-[#c4001a]"
      : "bg-[rgba(10,132,255,0.12)] text-[#0050a8]";
  const chip = (
    <span className={`flex items-center rounded ${compact ? "gap-px px-0.5 py-px" : "gap-0.5 rounded-md py-0.5 pl-0.5 pr-1"} ${color}`}>
      {/* 화살표는 늘 같은 폭(14px) 칸 가운데: 줄마다 화살표 자리가 같다 */}
      <span className={`flex ${compact ? "w-[10px]" : "w-[14px]"} flex-none flex-col items-center leading-none ${c.tier === "big" && !muted ? "hm-arrow-hop" : ""}`}>
        <PixelArrow c={c} px={compact ? 9 : SIZE[c.tier]} muted={muted} />
        {c.tier === "big" && (
          <span className={compact ? "-mt-1" : "-mt-1.5"}>
            <PixelArrow c={c} px={compact ? 9 : SIZE[c.tier]} muted={muted} />
          </span>
        )}
      </span>
      <span className={`font-bold tabular-nums ${compact ? "text-[10px] leading-none" : "text-[12px]"}`}>{c.pct}%</span>
    </span>
  );
  // 누르면 근거(같은 조건의 바로 앞 거래와 계산)를 보여 준다(사용자 요청 2026-11-26)
  const diff = price - prev;
  const fmt = (d?: string | null) => (d ? d.replaceAll("-", ".") : "");
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
  return (
    <Popover
      label={label}
      trigger={chip}
      triggerClassName="rounded-md outline-none transition-transform duration-150 hover:scale-105 focus-visible:ring-2 focus-visible:ring-[#0a84ff]"
      // 흰 패널 위에서 구분되게 옅은 회청색 바탕(사용자 요청 2026-11-26)
      boxClassName="bg-[#eef2f7]"
    >
      {/* 간단히: 앞 거래·현 거래·차이 세 줄과 참고 한 줄(같은 단지·면적·층 기준은 화살표 설명 aria-label에) */}
      <span className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px] tabular-nums">
        <span className="text-[#6e6e73]">앞 거래</span>
        <span>
          {fmt(prevDate)} · <b className="font-semibold">{formatKrwExact(prev)}</b>
          {prevDate && dealDate && <span className="text-[#6e6e73]"> ({gapLabel(prevDate, dealDate)} 전)</span>}
        </span>
        <span className="text-[#6e6e73]">현 거래</span>
        <span>
          {fmt(dealDate)} · <b className="font-semibold">{formatKrwExact(price)}</b>
        </span>
        <span className="text-[#6e6e73]">차&nbsp;&nbsp;&nbsp;이</span>
        <span className={`font-semibold ${c.dir === "up" ? "text-[#c4001a]" : "text-[#0050a8]"}`}>
          {sign}
          {formatKrwExact(Math.abs(diff))} ({sign}
          {c.pct}%)
        </span>
      </span>
      <span className="mt-2 block text-[11px] text-[#6e6e73]">*2년 안의 앞 거래만 비교합니다.</span>
      <span className="block text-[11px] text-[#6e6e73]">*동, 향, 수리 상태 등에 따라 가격이 다를 수 있는 점 참고</span>
    </Popover>
  );
}
