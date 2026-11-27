import { cellsPath } from "@/lib/pixelArt";

/**
 * 픽셀 보물상자(상자 그림이 없어 코드로 그림, specs/002 Q6). 뚜껑(위 4줄)과 몸통을 따로 그려 열 때 뚜껑만 들린다.
 * palette: 보통 상자는 나무·금, 첫 로그인 선물(수박)은 수박 색.
 */
const LID = ["..########..", ".#wwwwwwww#.", "#wsswwwwssw#", "############"];
const BODY = ["#wwwwyywwww#", "#wsswykwssw#", "#wwwwyywwww#", "#wwwwwwwwww#", "#wsswwwwssw#", "############"];

const PALETTES = {
  wood: { w: "#c9873b", s: "#8a5620", y: "#ffd25e", k: "#1d1d1f" },
  melon: { w: "#3fae4f", s: "#1d6b2c", y: "#ff4d5e", k: "#1d1d1f" },
} as const;

export default function PixelChest({
  size = 44,
  open = false,
  palette = "wood",
}: {
  size?: number;
  open?: boolean;
  palette?: keyof typeof PALETTES;
}) {
  const p = PALETTES[palette];
  return (
    <svg width={size} height={(size * 12) / 12} viewBox="0 -2 12 12" shapeRendering="crispEdges" aria-hidden="true">
      <g style={{ transform: open ? "translate(0, -2px) rotate(-12deg)" : undefined, transformOrigin: "0 4px", transition: "transform 0.3s" }}>
        <path d={cellsPath(LID, "#")} fill="#1d1d1f" />
        <path d={cellsPath(LID, "w")} fill={p.w} />
        <path d={cellsPath(LID, "s")} fill={p.s} />
      </g>
      <g transform="translate(0 4)">
        <path d={cellsPath(BODY, "#")} fill="#1d1d1f" />
        <path d={cellsPath(BODY, "w")} fill={p.w} />
        <path d={cellsPath(BODY, "s")} fill={p.s} />
        <path d={cellsPath(BODY, "y")} fill={p.y} />
        <path d={cellsPath(BODY, "k")} fill={p.k} />
      </g>
    </svg>
  );
}
