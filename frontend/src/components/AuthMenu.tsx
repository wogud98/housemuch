"use client";

import Presence from "@/components/Presence";
import { useCallback, useEffect, useState } from "react";

import Link from "next/link";

import LoginLink from "@/components/LoginLink";
import ProviderLogo from "@/components/ProviderLogo";
import Popover from "@/components/Popover";
import SlidePresence from "@/components/SlidePresence";
import { deleteAccount, logout, type Me, postConsent } from "@/lib/api";
import { onLoginResult } from "@/lib/loginPopup";
import { refreshMe, useMe } from "@/lib/session";

const LOGIN_RESULT: Record<string, string> = {
  failed: "로그인하지 못했습니다. 다시 시도해 주세요.",
  cancelled: "로그인을 취소했습니다.",
  unavailable: "이 로그인 방식은 아직 준비되지 않았습니다.",
};

/**
 * 상단 로그인 메뉴(ADR-0006). 로그인 전: Google·카카오 선택. 로그인 뒤: 닉네임 → 로그아웃·탈퇴.
 * 첫 로그인은 만 14세 이상 확인 + 처리방침 동의 창을 띄운다. 지도·시세는 로그인 없이, 상담·살 수 있는 곳·지도 설정은 로그인 후.
 */
export default function AuthMenu({ onOpenMyPage, onOpenFeedback }: { onOpenMyPage?: () => void; onOpenFeedback?: () => void }) {
  const me = useMe() ?? null;
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refresh = useCallback(() => void refreshMe(), []);

  useEffect(() => {
    // 로그인 화면에서 돌아오면 ?login=… 이 붙어 있다: 안내를 띄우고 주소에서 지운다
    const params = new URLSearchParams(window.location.search);
    const result = params.get("login");
    const t = window.setTimeout(() => {
      if (result && LOGIN_RESULT[result]) setNotice(LOGIN_RESULT[result]);
      refresh();
    }, 0);
    if (result) {
      params.delete("login");
      const q = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (q ? `?${q}` : ""));
    }
    return () => window.clearTimeout(t);
  }, [refresh]);

  // 팝업 로그인 결과: 새로고침 없이 로그인 상태만 다시 받는다(첫 로그인이면 동의 카드가 뜬다)
  useEffect(
    () =>
      onLoginResult((result) => {
        if (LOGIN_RESULT[result]) setNotice(LOGIN_RESULT[result]);
        else if (result === "ok") setNotice("로그인했습니다.");
        refresh();
      }),
    [refresh],
  );

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const run = async (fn: () => Promise<void>, done: string) => {
    try {
      await fn();
      setNotice(done);
    } catch {
      setNotice("요청을 처리하지 못했습니다.");
    } finally {
      setConfirmDelete(false);
      refresh();
    }
  };

  return (
    <>
      {/* key: 로그인 전·후 메뉴를 다른 부품으로(로그인 메뉴가 열린 채 로그인돼도 계정 메뉴가 저절로 열리지 않게) */}
      {me?.logged_in ? (
        <Popover
          key="account"
          label="내 계정"
          trigger={
            <span className="flex items-center gap-1.5">
              <span aria-label={me.nickname ?? "내 계정"} className="grid size-6 place-items-center rounded-full bg-[#0071e3] text-[12px] font-semibold text-white">
                {me.nickname?.slice(0, 1) ?? "?"}
              </span>
              {/* 좁은 화면(1280px 미만)은 닉네임 없이 동그라미만(사용자 결정 2026-11-26). 이름은 메뉴 안에 */}
              <span className="max-xl:hidden">{me.nickname}</span>
            </span>
          }
          triggerClassName="hm-glass flex h-[46px] shrink-0 items-center whitespace-nowrap rounded-xl px-2.5 text-[14px] font-medium text-[#1d1d1f] xl:px-3.5"
        >
          {(close) => (
            <>
          <span className="block text-[14px] font-semibold">{me.nickname}</span>
          <span className="block text-[12px] text-[#6e6e73]">{me.provider === "kakao" ? "카카오" : "Google"} 계정으로 로그인</span>
          {onOpenMyPage && !me.needs_consent && (
            <button type="button" onClick={() => {
                close();
                onOpenMyPage();
              }} className="mt-2 block w-full rounded-lg px-2 py-1.5 text-left font-semibold text-[#0066cc] hover:bg-[#f2f2f7]">
              마이페이지 · 즐겨찾기
            </button>
          )}
              {onOpenFeedback && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    onOpenFeedback();
                  }}
                  className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-[#f2f2f7]"
                >
                  의견 보내기
                </button>
              )}
          <button type="button" onClick={() => void run(logout, "로그아웃했습니다.")} className="mt-1 block w-full rounded-lg px-2 py-1.5 text-left hover:bg-[#f2f2f7]">
            로그아웃
          </button>
          {confirmDelete ? (
            <span className="mt-1 block rounded-lg bg-[#fff4f2] p-2 text-[12px] text-[#3a3a3c]">
              탈퇴하면 계정과 로그인 기록, 즐겨찾기가 바로 지워집니다.
              <button type="button" onClick={() => void run(deleteAccount, "탈퇴했습니다.")} className="mt-1.5 block w-full rounded-md bg-[#d70015] py-1.5 text-[13px] font-semibold text-white">
                탈퇴하기
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="block w-full rounded-lg px-2 py-1.5 text-left text-[#d70015] hover:bg-[#f2f2f7]">
              탈퇴
            </button>
          )}
            </>
          )}
        </Popover>
      ) : (
        <Popover
          key="login"
          label="로그인"
          trigger={<span>로그인</span>}
          triggerClassName="hm-glass flex h-[46px] shrink-0 items-center whitespace-nowrap rounded-xl px-2.5 text-[13px] font-medium text-[#1d1d1f] lg:px-4 lg:text-[14px]"
        >
          {(close) => (
            <>
          <span className="block text-[13px] font-semibold">로그인</span>
          <span className="mt-0.5 flex flex-col text-[12px] text-[#6e6e73]">
            <span>지도·시세는 로그인 없이 볼 수 있습니다.</span>
            <span>상담·예산·지도 설정은 로그인 후 됩니다.</span>
          </span>
          <LoginLink provider="google" className="mt-2.5 flex h-10 items-center justify-center gap-2 rounded-lg bg-white text-[14px] font-medium text-[#1d1d1f] ring-1 ring-black/15 hover:bg-[#f5f5f7]">
            <ProviderLogo provider="google" />
            Google로 계속하기
          </LoginLink>
          <LoginLink provider="kakao" className="mt-1.5 flex h-10 items-center justify-center gap-2 rounded-lg bg-[#fee500] text-[14px] font-medium text-black/85 hover:brightness-95">
            <ProviderLogo provider="kakao" />
            카카오로 계속하기
          </LoginLink>
          <span className="mt-2 flex items-center justify-center gap-3 text-[12px]">
            <Link href="/privacy" className="text-[#0066cc] hover:underline">
              개인정보 처리방침
            </Link>
            {onOpenFeedback && (
              <button
                type="button"
                onClick={() => {
                  close();
                  onOpenFeedback();
                }}
                className="text-[#0066cc] hover:underline"
              >
                의견 보내기
              </button>
            )}
          </span>
            </>
          )}
        </Popover>
      )}

      {/* 첫 로그인: 만 14세 이상 확인 + 처리방침 동의 */}
      <div className="fixed inset-x-4 bottom-8 z-50 flex justify-center sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2">
        <SlidePresence value={me?.logged_in && me.needs_consent ? me : null} side="bottom" render={(m) => <ConsentCard me={m} onDone={() => { setNotice("동의를 마쳤습니다."); refresh(); }} />} />
      </div>
      <Presence
        value={notice}
        render={(n, cls) => (
          <p role="status" className={`hm-glass ${cls} fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-[13px] text-[#1d1d1f]`}>
            {n}
          </p>
        )}
      />
    </>
  );
}

function ConsentCard({ me, onDone }: { me: Me; onDone: () => void }) {
  const [age, setAge] = useState(false);
  const [policy, setPolicy] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <section aria-label="가입 동의" className="hm-sheet w-[min(24rem,calc(100vw-2rem))] p-5 text-[14px] text-[#1d1d1f]">
      <h2 className="text-[18px] font-bold">{me.nickname}님, 반갑습니다</h2>
      {/* 문장마다 한 줄(문장 중간에서 줄이 바뀌지 않게) */}
      <p className="mt-1 flex flex-col text-[13px] text-[#6e6e73]">
        <span>처음 로그인하셨네요.</span>
        <span>아래 두 가지에 동의하면 바로 시작합니다.</span>
      </p>
      <label className="mt-3 flex items-center gap-2">
        <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} className="size-4 accent-[#0071e3]" />
        만 14세 이상입니다
      </label>
      <label className="mt-2 flex items-center gap-2">
        <input type="checkbox" checked={policy} onChange={(e) => setPolicy(e.target.checked)} className="size-4 accent-[#0071e3]" />
        <span>
          <a href="/privacy" target="_blank" className="text-[#0066cc] underline">
            개인정보 처리방침
          </a>
          ({me.policy_version})에 동의합니다
        </span>
      </label>
      <button
        type="button"
        disabled={!age || !policy || busy}
        onClick={() => {
          setBusy(true);
          postConsent()
            .then(onDone)
            .catch(() => setBusy(false));
        }}
        className="mt-4 h-10 w-full rounded-xl bg-[#0071e3] font-semibold text-white disabled:bg-[#c7c7cc]"
      >
        동의하고 시작하기
      </button>
      <p className="mt-2.5 flex flex-col gap-0.5 text-[12px] text-[#6e6e73]">
        <span>이메일은 받지 않습니다.</span>
        <span>동의하지 않으면 계정 메뉴에서 탈퇴할 수 있습니다.</span>
      </p>
    </section>
  );
}
