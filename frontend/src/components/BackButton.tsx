/** 오른쪽 패널 머리의 "‹ 이전" 단추(지역 거래에서 단지로 넘어온 뒤 되돌아가기, 사용자 요청 2026-11-26) */
export default function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      aria-label="이전 화면으로"
      title="이전 화면으로 · 오른쪽 클릭 두 번과 같음"
      className="hm-sheet-enter -ml-1 mb-1 flex min-h-8 items-center gap-0.5 rounded-lg px-1.5 text-[14px] font-semibold text-[#0066cc] hover:bg-[rgba(0,113,227,0.08)]"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m15 18-6-6 6-6" />
      </svg>
      이전
    </button>
  );
}
