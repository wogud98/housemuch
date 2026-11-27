"use client";

import { useState } from "react";

import { deleteAccount } from "@/lib/api";
import { showNotice } from "@/lib/notice";
import { refreshMe } from "@/lib/session";

/**
 * 탈퇴 단추(한 곳): 한 번 누르면 무엇이 지워지는지 보여 주고, 한 번 더 눌러야 탈퇴한다.
 * 쓰는 곳: 마이페이지 아래쪽(사용자 결정 2026-11-27: 계정 메뉴에서 옮김), 첫 동의 카드("동의하지 않고 탈퇴" — 동의 전에는
 * 마이페이지가 열리지 않으므로). 끝나면 로그인 상태를 다시 받아 화면이 로그아웃 상태로 바뀐다.
 */
export default function AccountDeleteButton({ label = "탈퇴", className = "" }: { label?: string; className?: string }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      await deleteAccount();
      showNotice("탈퇴했습니다.");
    } catch {
      showNotice("요청을 처리하지 못했습니다.");
    } finally {
      setBusy(false);
      setConfirm(false);
      void refreshMe();
    }
  };

  if (!confirm) {
    return (
      <button type="button" onClick={() => setConfirm(true)} className={`text-[13px] text-[#d70015] hover:underline ${className}`}>
        {label}
      </button>
    );
  }
  return (
    <div role="alert" className={`rounded-lg bg-[#fff4f2] p-3 text-[12px] text-[#3a3a3c] ${className}`}>
      {/* 문장마다 한 줄 */}
      <p className="flex flex-col">
        <span>탈퇴하면 계정과 로그인 기록, 즐겨찾기가 바로 지워집니다.</span>
        <span>되돌릴 수 없습니다.</span>
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => setConfirm(false)} disabled={busy} className="h-8 flex-1 rounded-md bg-white text-[13px] font-medium ring-1 ring-black/10">
          취소
        </button>
        <button type="button" onClick={() => void run()} disabled={busy} className="h-8 flex-1 rounded-md bg-[#d70015] text-[13px] font-semibold text-white disabled:opacity-60">
          탈퇴하기
        </button>
      </div>
    </div>
  );
}
