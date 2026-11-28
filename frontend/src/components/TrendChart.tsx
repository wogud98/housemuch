"use client";

import { useState } from "react";

import { useColorAssist } from "@/lib/colorAssist";
import { changeTone } from "@/lib/priceChange";
import { labelIndices, linePath, niceTicks, periodChange, type Point, xPositions } from "@/lib/trend";

/**
 * 시세 추이 꺾은선 그래프(계열 1개). 라이브러리 없이 SVG로 그린다.
 * 규격(dataviz 지침): 선 2px, 끝점 지름 8px + 흰 테두리 2px, 면적은 같은 색 10%, 격자 1px 실선.
 * 마우스를 올리면 그 달의 값이 뜬다. 화면 읽기 프로그램용으로 같은 값을 표로도 둔다.
 */
const W = 300;
const H = 110;
const PAD = { top: 10, right: 12, bottom: 22, left: 52 };
const LINE_COLOR = "#0a84ff"; // 애플 시스템 블루(선택 테두리와 같은 강조색). 흰 배경 대비 3.6:1 — 그래프 선 기준 3:1 이상

export default function TrendChart({
  title,
  points,
  format,
}: {
  title: string;
  points: Point[];
  format: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const assist = useColorAssist(); // 기간 변화 글자색(오르내림 색, lib/priceChange)
  const values = points.map((p) => p.value).filter((v): v is number => v !== null);
  if (values.length === 0) return <p className="text-xs text-neutral-500">추이를 그릴 만큼 거래가 없습니다.</p>;

  // 세로축은 늘 0부터(지역마다 기준이 달라 보이지 않게, 사용자 의견 2026-11-26). 변화 폭은 아래 "기간 변화"로 보여 준다
  const ticks = niceTicks(0, Math.max(...values), 4);
  const change = periodChange(points.map((p) => p.value));
  const domain: [number, number] = [ticks[0], ticks[ticks.length - 1]];
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const xs = xPositions(points.length, innerW);
  const labeled = labelIndices(points.length);
  const yOf = (v: number) => innerH - ((v - domain[0]) / (domain[1] - domain[0] || 1)) * innerH;
  const path = linePath(points, innerW, innerH, domain);
  const lastIdx = points.findLastIndex((p) => p.value !== null);
  const active = hover ?? lastIdx;
  const activePoint = points[active];

  return (
    <figure className="m-0">
      <figcaption className="text-xs font-medium text-neutral-700">{title}</figcaption>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="mt-1 block h-auto w-full"
          role="img"
          aria-label={`${title}: ${points.map((p) => `${p.full ?? p.label} ${p.value === null ? "데이터 부족" : format(p.value)}`).join(", ")}`}
          onMouseLeave={() => setHover(null)}
        >
          <g transform={`translate(${PAD.left},${PAD.top})`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={0} x2={innerW} y1={yOf(t)} y2={yOf(t)} stroke="#e5e7e6" strokeWidth={1} />
                <text x={-8} y={yOf(t)} dy="0.32em" textAnchor="end" fontSize={10} fill="#6b7280">
                  {format(t)}
                </text>
              </g>
            ))}
            {/* 면적: 선 아래를 같은 색 10%로 옅게 */}
            {path && !path.includes("M", 1) && (
              <path d={`${path}L${xs[lastIdx]},${innerH}L${xs[points.findIndex((p) => p.value !== null)]},${innerH}Z`} fill={LINE_COLOR} opacity={0.1} />
            )}
            <path d={path} fill="none" stroke={LINE_COLOR} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {/* 달이 많으면 마지막 달에서 거꾸로 몇 칸마다(lib/trend labelIndices). 같은 이름이 해마다 반복되므로 키는 순번 */}
            {points.map((p, i) =>
              labeled.has(i) ? (
                <text key={i} x={xs[i]} y={innerH + 15} textAnchor="middle" fontSize={10} fill="#6b7280">
                  {p.label}
                </text>
              ) : null,
            )}
            {activePoint?.value != null && (
              <>
                {hover !== null && <line x1={xs[active]} x2={xs[active]} y1={0} y2={innerH} stroke="#9ca3af" strokeWidth={1} />}
                <circle cx={xs[active]} cy={yOf(activePoint.value)} r={4} fill={LINE_COLOR} stroke="#ffffff" strokeWidth={2} />
              </>
            )}
            {/* 마우스 감지 영역: 달마다 세로 띠. 점보다 넓게 잡아 쉽게 맞힐 수 있게 한다 */}
            {points.map((p, i) => {
              const half = innerW / Math.max(1, points.length - 1) / 2;
              return (
                <rect
                  key={`hit-${i}`}
                  x={xs[i] - half}
                  y={0}
                  width={half * 2}
                  height={innerH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                />
              );
            })}
          </g>
        </svg>
        {activePoint && (
          <p className="mt-0.5 flex justify-between gap-2 text-xs tabular-nums text-neutral-700" aria-live="polite">
            <span>
              <span className="text-neutral-500">{activePoint.full ?? activePoint.label}</span>{" "}
              <b className="font-semibold">{activePoint.value === null ? "데이터 부족" : format(activePoint.value)}</b>
            </span>
            {change !== null && (
              <span
                className={change === 0 ? "text-neutral-500" : undefined}
                style={change === 0 ? undefined : { color: changeTone(change > 0 ? "up" : "down", assist).text }}
              >
                기간 변화 {change > 0 ? "+" : ""}
                {change}%
              </span>
            )}
          </p>
        )}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {points.map((p, i) => (
            <tr key={i}>
              <th scope="row">{p.full ?? p.label}</th>
              <td>{p.value === null ? "데이터 부족" : format(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
