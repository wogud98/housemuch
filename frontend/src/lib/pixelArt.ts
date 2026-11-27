/**
 * 픽셀 그림(로고 테마) 공통: 칸 그림(문자열 줄) → SVG path 하나.
 * 칸마다 rect를 만들면 화면 요소가 많아지므로(거래가 많은 단지는 수만 개) 같은 글자의 칸을 한 path로 묶는다.
 * 쓰는 곳: 오르내림 화살표(PriceArrow), 확대 단계 포인터(ZoomScale). viewBox는 "0 0 줄길이 줄수", shape-rendering은 crispEdges.
 */
export function cellsPath(grid: readonly string[], ch: string): string {
  return grid.flatMap((row, y) => [...row].map((c, x) => (c === ch ? `M${x} ${y}h1v1h-1z` : ""))).join("");
}
