"use client";

import LoginLink from "@/components/LoginLink";
import ModalSheet from "@/components/ModalSheet";
import ProviderLogo from "@/components/ProviderLogo";

/** 로그인이 필요한 기능을 누르면 뜨는 작은 카드(틀은 ModalSheet 공통). */
export default function LoginPrompt({ feature, onClose, cls = "hm-sheet-enter" }: { feature: string; onClose: () => void; cls?: string }) {
  return (
    <ModalSheet label="로그인 필요" onClose={onClose} cls={cls}>
        <h2 className="text-[18px] font-bold">로그인이 필요합니다</h2>
        <p className="mt-1 flex flex-col text-[13px] text-[#6e6e73]">
          <span>‘{feature}’은 로그인 후 이용할 수 있습니다.</span>
          <span>지도·시세는 로그인 없이 볼 수 있습니다.</span>
        </p>
        <LoginLink provider="google" className="mt-4 flex h-10 items-center justify-center gap-2 rounded-lg bg-white text-[14px] font-medium ring-1 ring-black/15 hover:bg-[#f5f5f7]">
          <ProviderLogo provider="google" />
          Google로 계속하기
        </LoginLink>
        <LoginLink provider="kakao" className="mt-1.5 flex h-10 items-center justify-center gap-2 rounded-lg bg-[#fee500] text-[14px] font-medium text-black/85 hover:brightness-95">
          <ProviderLogo provider="kakao" />
          카카오로 계속하기
        </LoginLink>
        <button type="button" onClick={onClose} className="mt-2 w-full py-1.5 text-[13px] text-[#6e6e73] hover:text-[#1d1d1f]">
          닫기
        </button>
    </ModalSheet>
  );
}
