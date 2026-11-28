import { Fragment } from "react";

import { TIER_BG } from "@/components/HatTile";
import { type OddsKey, oddsParts } from "@/lib/wardrobeOdds";

/** 꽝 색 칸: 상자 여는 연출의 꽝 빛(회색)과 같은 계열 */
const CHIP: Record<OddsKey, string> = { stray: TIER_BG.stray, house: TIER_BG.house, divine: TIER_BG.divine, miss: "bg-[#c7c7cc]" };

/**
 * 상자 확률 한 줄에 등급 색 칸(사용자 요청 2026-11-28): 이름 앞에 모자 칸 바탕과 같은 색(길냥이 흰색·집냥이 보라·묘신 황금, 꽝 회색).
 * 색 칸은 꾸밈이라 화면 읽기 프로그램은 글자만 읽는다. 칸 크기는 글자 크기를 따른다(옷장 12px·상자 아래 10px)
 */
export default function OddsLine({ odds }: { odds: Record<string, number> }) {
  return oddsParts(odds).map((p, i) => (
    <Fragment key={p.key}>
      {i > 0 && " · "}
      <span className="whitespace-nowrap">
        <span aria-hidden="true" className={`mr-[0.2em] inline-block size-[0.8em] border border-[#1d1d1f] align-[-0.05em] ${CHIP[p.key]}`} />
        {p.label} {p.pct}%
      </span>
    </Fragment>
  ));
}
