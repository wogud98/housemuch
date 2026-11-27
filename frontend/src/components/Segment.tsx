"use client";

import SegIndicator from "@/components/SegIndicator";

/**
 * 선택 칸 묶음(라디오): 흰 하이라이트가 고른 칸으로 미끄러진다(SegIndicator). 예산 패널·상담 전 설문이 함께 쓴다.
 * value가 null이면 아무것도 고르지 않은 상태(필수 질문의 처음).
 */
export default function Segment<T extends string | number>({
  options,
  value,
  onChange,
  label,
  className = "",
}: {
  options: readonly { key: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`hm-seg hm-seg-slide flex text-[12px] ${className}`}>
      <SegIndicator watch={value} />
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onChange(o.key)}
          data-label={o.label}
          className="hm-seg-item whitespace-nowrap px-2.5 py-1"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
