/**
 * 로딩 화면 마크(사용자 요청 2026-11-26): 픽셀 지도 히트맵 위로 사이트 커서가 미끄러져 와서 한 지역을 누르고,
 * 그 지역 테두리가 파랗게 그려진다 — 실제 지도에서 지역을 고르는 모습을 그대로 축소해 보여 준다.
 * 칸 하나 = 1단위(20×14). 지역 색은 지도 기본 색 체계(그라파이트), 선택 테두리는 지도와 같은 시스템 블루(#0a84ff),
 * 커서는 사이트 커서(public/cursors/arrow.svg)와 같은 모양·형광 연두. 로고 테마대로 진한 테두리·블록 그림자.
 * 커서는 처음부터 지역 위에 있고 화면이 뜨면 바로 누른다. 테두리는 실제 로딩 진행률만큼 차오른다(진행 표시).
 * 움직임은 globals.css의 .hm-mark-*.
 */
import { RAMPS } from "@/lib/colors";

// 지역 배치(. = 바다). E가 커서가 고르는 지역
const GRID = [
  "...AAAABBBBBCCCCCC..",
  "..AAAAABBBBBCCCCCCC.",
  ".AAAAAABBBBBCCCCCCC.",
  ".AAAAAABBBBBCCCCCCCC",
  ".DDDDDDEEEEECCCCCCCC",
  "DDDDDDDEEEEECCCCCCC.",
  "DDDDDDDEEEEEEEGGGGG.",
  "DDDDDDDEEEEEEEGGGGGG",
  ".DDDDDDEEEEEEEGGGGGG",
  ".DDDDDDDDEEEEEGGGGG.",
  "..HHHHHHHIIIIIGGGG..",
  "..HHHHHHHIIIIIGGG...",
  "...HHHHHHIIIII......",
  "....HHHHHIIII.......",
];
const G = RAMPS.graphite;
const FILL: Record<string, string> = { A: G[2], B: G[4], C: G[1], D: G[3], E: G[5], G: G[2], H: G[4], I: G[1] };
// 고르는 지역(E)의 바깥선(칸 모서리 좌표, 시계 방향). 테두리가 그려지는 길
const SELECTED = "M7 4 H12 V6 H14 V10 H9 V9 H7 Z";

/** 이웃 칸과 지역이 다른 변마다 짧은 선(지역 경계) */
function borders(): string {
  const at = (x: number, y: number) => GRID[y]?.[x] ?? ".";
  let d = "";
  GRID.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === ".") return;
      if (at(x + 1, y) !== c) d += `M${x + 1} ${y}V${y + 1}`;
      if (at(x, y + 1) !== c) d += `M${x} ${y + 1}H${x + 1}`;
      if (at(x - 1, y) === ".") d += `M${x} ${y}V${y + 1}`;
      if (at(x, y - 1) === ".") d += `M${x} ${y}H${x + 1}`;
    }),
  );
  return d;
}
const BORDERS = borders();

/** progress: 0~100. 파란 테두리가 이만큼 그려진다(로딩 진행 표시, 사용자 결정 2026-11-26) */
export default function PixelMapMark({ className = "", progress = 100 }: { className?: string; progress?: number }) {
  const done = progress >= 100;
  return (
    <svg viewBox="-0.5 -0.5 21 15" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="hm-mark-cursor" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e3ff7a" />
          <stop offset=".45" stopColor="#c2ff2e" />
          <stop offset="1" stopColor="#8fd400" />
        </linearGradient>
      </defs>
      <g className="hm-mark-map" shapeRendering="crispEdges">
        {GRID.flatMap((row, y) =>
          [...row].map((c, x) => (c === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={FILL[c]} />)),
        )}
        <path d={BORDERS} stroke="#1d1d1f" strokeWidth={0.12} fill="none" />
      </g>
      {/* 고른 지역: 서리 낀 유리처럼 살짝 밝아지고, 파란 테두리가 한 바퀴 그려진다(빛 두 겹은 지도 선택 테두리와 같은 느낌) */}
      <path className="hm-mark-frost" d={SELECTED} fill="rgba(255,255,255,0.22)" style={{ opacity: done ? 1 : 0 }} />
      <path className="hm-mark-glow" d={SELECTED} pathLength={100} fill="none" stroke="#0a84ff" strokeWidth={0.9} strokeOpacity={0.35} strokeLinejoin="round" style={{ strokeDashoffset: 100 - progress }} />
      <path className="hm-mark-line" d={SELECTED} pathLength={100} fill="none" stroke="#0a84ff" strokeWidth={0.32} strokeLinejoin="round" style={{ strokeDashoffset: 100 - progress }} />
      {/* 누른 자리의 물결 */}
      <circle className="hm-mark-ripple" cx={10.5} cy={7} r={1.6} fill="none" stroke="#f2f2f4" strokeWidth={0.18} />
      {/* 사이트 커서: 끝이 (10.5, 7)에 닿는다. 32단위 커서 그림을 0.11배. 누른 뒤 픽셀 조각으로 흩어진다 */}
      <g className="hm-mark-cursor-gone">
        <g transform="translate(10.5 7) scale(0.11) translate(-5 -3.2)">
          <g className="hm-mark-cursor-press">
            <path d="M5 3.2 L5 23.6 L10.3 19.2 L13.8 27.2 L17.6 25.5 L14.2 17.8 L21 17.8 Z" transform="translate(2 2.4)" fill="#2c2c2e" />
            <path d="M5 3.2 L5 23.6 L10.3 19.2 L13.8 27.2 L17.6 25.5 L14.2 17.8 L21 17.8 Z" fill="url(#hm-mark-cursor)" stroke="#121214" strokeWidth={1.8} strokeLinejoin="round" />
            <path d="M6.6 6.6 L6.6 17" stroke="#fff" strokeWidth={1.4} strokeLinecap="round" opacity={0.85} />
          </g>
        </g>
      </g>
      {BITS.map((b, i) => (
        <rect
          key={i}
          className="hm-mark-bit"
          x={b.x}
          y={b.y}
          width={0.42}
          height={0.42}
          fill={b.c}
          shapeRendering="crispEdges"
          style={{ "--x": `${b.dx}px`, "--y": `${b.dy}px`, "--d": `${b.d}s` } as React.CSSProperties}
        />
      ))}
    </svg>
  );
}

// 커서가 흩어질 픽셀 조각: 커서 모양 안의 자리(커서 끝 10.5,7 기준)에서 위로 흩어진다. 위치·방향은 고정값(매번 같은 모습)
const BITS = [
  [10.6, 7.3, -0.6, -3.6, 0.0, "#c2ff2e"],
  [10.6, 7.9, 0.4, -4.4, 0.04, "#8fd400"],
  [10.6, 8.5, -1.0, -3.0, 0.08, "#c2ff2e"],
  [11.0, 8.0, 0.9, -3.8, 0.02, "#e3ff7a"],
  [11.0, 8.6, 1.4, -2.8, 0.1, "#c2ff2e"],
  [11.4, 8.4, 0.2, -4.8, 0.06, "#121214"],
  [11.4, 9.0, 1.8, -3.4, 0.12, "#8fd400"],
  [10.6, 9.1, -1.4, -4.0, 0.14, "#121214"],
  [11.8, 8.8, 2.2, -4.2, 0.05, "#c2ff2e"],
  [11.0, 9.3, 0.6, -5.0, 0.16, "#e3ff7a"],
].map(([x, y, dx, dy, d, c]) => ({ x: x as number, y: y as number, dx: dx as number, dy: dy as number, d: d as number, c: c as string }));
