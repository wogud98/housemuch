"use client";

import { popupFeatures, ROADVIEW_ENABLED, ROADVIEW_WINDOW, roadviewUrl } from "@/lib/roadview";

/**
 * 단지 위치의 카카오맵 로드뷰를 우리 사이트 위에 뜨는 작은 창으로 여는 단추(A안, 2026-11-26 새 탭 → 새 창).
 * 창을 막는 브라우저(팝업 차단)나 휴대폰에서는 원래 링크대로 새 탭으로 열린다. 좌표가 아직 없는 단지에는 보이지 않는다.
 * 나중에 패널 안에서 바로 보기(B안)로 넓혀도 이 자리를 그대로 쓴다.
 */
export default function RoadviewLink({ lat, lng }: { lat: number | null; lng: number | null }) {
  const href = roadviewUrl(lat, lng);
  if (!ROADVIEW_ENABLED || !href) return null; // 지금은 막아 둠(lib/roadview ROADVIEW_ENABLED)
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        // 휴대폰은 창 개념이 없어 탭이 자연스럽다. 넓은 화면에서만 창으로
        if (!window.matchMedia("(min-width: 640px)").matches) return;
        const w = window.open(href, ROADVIEW_WINDOW, popupFeatures(window));
        if (w) {
          w.opener = null; // noopener와 같은 효과(카카오 페이지가 우리 창을 건드리지 못하게)
          w.focus();
          e.preventDefault();
        }
      }}
      aria-label="로드뷰 보기(카카오맵, 새 창)"
      className="flex min-h-11 items-center justify-between rounded-[12px] bg-white px-4 text-[14px] font-semibold text-[#0066cc] shadow-[0_0_0_0.5px_rgba(0,0,0,0.08)] transition-colors duration-150 hover:bg-[#f5f5f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a84ff]"
    >
      <span className="flex items-center gap-2">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="5" r="2.5" />
          <path d="M12 8v6M9 21l3-7 3 7M8 11h8" />
        </svg>
        로드뷰 보기
      </span>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 17 17 7M8 7h9v9" />
      </svg>
    </a>
  );
}
