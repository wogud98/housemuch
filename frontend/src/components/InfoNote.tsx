"use client";

import Popover from "@/components/Popover";

/** 동그라미 속 느낌표: 누르면 확인이 필요한 규정의 기간·상태와 출처를 보여 준다. */
export default function InfoNote({
  title,
  lines,
  sources,
}: {
  title: string;
  lines: string[];
  sources: { title: string; url: string }[];
}) {
  return (
    <Popover
      label={`${title} 안내`}
      triggerClassName="ml-1 inline-grid size-[18px] place-items-center rounded-full border-[1.5px] border-[#c96a00] align-[-3px] text-[11px] font-bold leading-none text-[#c96a00] hover:bg-[#c96a00]/10"
      trigger={<span aria-hidden="true">!</span>}
    >
      <span className="block font-semibold">{title}</span>
      {lines.map((l) => (
        <span key={l} className="mt-1 block text-[#3a3a3c]">
          {l}
        </span>
      ))}
      {sources.length > 0 && (
        <span className="mt-2 block border-t border-black/10 pt-2 text-[12px]">
          <span className="block text-[#6e6e73]">출처</span>
          {sources.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="mt-0.5 block text-[#0066cc] hover:underline">
              {s.title}
            </a>
          ))}
        </span>
      )}
    </Popover>
  );
}
