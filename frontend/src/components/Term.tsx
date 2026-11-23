"use client";

import Popover from "@/components/Popover";
import { GLOSSARY, type TermKey } from "@/lib/glossary";

/** 전문용어: 점선 밑줄, 누르면 뜻과 예시를 보여 준다. */
export default function Term({ k, children }: { k: TermKey; children?: React.ReactNode }) {
  const g = GLOSSARY[k];
  return (
    <Popover
      label={`${g.title} 설명`}
      trigger={children ?? g.title}
      triggerClassName="cursor-help underline decoration-[#0a84ff]/60 decoration-dotted decoration-[1.5px] underline-offset-[3px] hover:decoration-[#0a84ff]"
    >
      <span className="block font-semibold">{g.title}</span>
      <span className="mt-1 block text-[#3a3a3c]">{g.body}</span>
      {g.example && <span className="mt-2 block rounded-lg bg-[#f2f2f7] px-2.5 py-2 text-[12px] text-[#3a3a3c]">예) {g.example}</span>}
    </Popover>
  );
}
