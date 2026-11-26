import SegIndicator from "@/components/SegIndicator";
import type { HousingType } from "@/lib/api";

export const HOUSING_TYPES: { value: HousingType; label: string }[] = [
  { value: "apartment", label: "아파트" },
  { value: "officetel", label: "오피스텔" },
  { value: "row_house", label: "연립·다세대" },
  { value: "detached", label: "단독·다가구" },
];

/** 주택 유형 전환. 라디오 버튼 묶음이라 키보드(화살표)로도 고를 수 있다. */
export default function TypeSwitch({
  value,
  onChange,
}: {
  value: HousingType;
  onChange: (t: HousingType) => void;
}) {
  return (
    <fieldset className="hm-glass hm-seg-slide flex shrink-0 flex-wrap gap-0.5 rounded-xl p-[3px] text-[14px] text-[#1d1d1f] sm:flex-nowrap sm:text-[13px] lg:text-[14px]">
      <legend className="sr-only">주택 유형</legend>
      <SegIndicator watch={value} />
      {HOUSING_TYPES.map((t) => (
        <label
          key={t.value}
          data-label={t.label}
          className="hm-seg-item cursor-pointer whitespace-nowrap px-3.5 py-2 sm:px-2 lg:px-2.5 xl:px-3.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#0a84ff]"
        >
          <input
            type="radio"
            name="housing-type"
            value={t.value}
            checked={value === t.value}
            onChange={() => onChange(t.value)}
            className="sr-only"
          />
          {t.label}
        </label>
      ))}
    </fieldset>
  );
}
