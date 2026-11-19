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
    <fieldset className="flex flex-wrap gap-1 rounded-lg bg-white/95 text-neutral-900 p-1 text-sm shadow-md ring-1 ring-black/5">
      <legend className="sr-only">주택 유형</legend>
      {HOUSING_TYPES.map((t) => (
        <label
          key={t.value}
          className="cursor-pointer rounded-md px-2.5 py-1 has-[:checked]:bg-neutral-900 has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-orange-500"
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
