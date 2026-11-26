/**
 * 로딩 화면 마크: 픽셀로 그린 집(사용자 요청 2026-11-26, 로고와 같은 테마 — 픽셀·진한 테두리·블록 그림자).
 * "HOWs MUCH = 이 집 얼마?"를 집 한 채로. 칸 하나 = 1단위, 테두리 #1d1d1f, 벽 밝은 흰색, 지붕·창 로고의 파랑.
 */
const GRID = [
  ".......##.......",
  "......#RR#......",
  ".....#RRRR#.....",
  "....#RRRRRR#....",
  "...#RRRRRRRR#...",
  "..#RRRRRRRRRR#..",
  ".#RRRRRRRRRRRR#.",
  "################",
  ".#WWWWWWWWWWWW#.",
  ".#WBBBWWWWBBBW#.",
  ".#WBBBWWWWBBBW#.",
  ".#WWWWWDDWWWWW#.",
  ".#WWWWWDDWWWWW#.",
  ".#WWWWWDDWWWWW#.",
  "################",
];
const COLOR: Record<string, string> = {
  "#": "#1d1d1f", // 테두리
  R: "#4da3ff", // 지붕
  W: "#f2f2f4", // 벽
  B: "#9fd0ff", // 창
  D: "#2f7fd6", // 문
};

export default function PixelHouse({ className = "" }: { className?: string }) {
  const w = Math.max(...GRID.map((r) => r.length));
  return (
    <svg viewBox={`0 0 ${w} ${GRID.length}`} shapeRendering="crispEdges" aria-hidden="true" className={className}>
      {GRID.flatMap((row, y) =>
        [...row].map((c, x) => (COLOR[c] ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={COLOR[c]} /> : null)),
      )}
    </svg>
  );
}
