import type { ButtonHTMLAttributes, ReactNode } from "react";

/** 패널 머리의 동그란 아이콘 단추 모양(닫기·즐겨찾기·이 지역으로 이동이 함께 쓴다, 2026-11-27 공통화) */
export const PANEL_ICON_BUTTON =
  "grid size-[30px] shrink-0 place-items-center rounded-full bg-[rgba(118,118,128,0.14)] transition-colors";

export default function PanelIconButton({
  className = "text-[#6e6e73] hover:text-[#1d1d1f]",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return (
    <button type="button" {...rest} className={`${PANEL_ICON_BUTTON} ${className}`}>
      {children}
    </button>
  );
}

/** 오른쪽 패널(지역·단지·마이페이지)의 닫기 단추 */
export function PanelCloseButton({ onClick }: { onClick: () => void }) {
  return (
    <PanelIconButton onClick={onClick} aria-label="닫기">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </PanelIconButton>
  );
}
