"use client";

import { useId, useState } from "react";

import ModalSheet from "@/components/ModalSheet";
import { ApiError, postFeedback } from "@/lib/api";

const MIN = 5;
const MAX = 2000;

/**
 * 의견 보내기 창(사용자 요청 2026-11-26). 보낸 의견은 매일 아침 7시 정리 메일로 개발자(김재리)에게 전달된다.
 * 로그인하지 않아도 보낼 수 있고, 답장을 원하면 연락처를 남긴다(선택). page는 보내던 화면(서버가 함께 저장).
 */
export default function FeedbackDialog({ page, onClose, cls }: { page: string; onClose: () => void; cls?: string }) {
  const id = useId();
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const length = message.trim().length;
  const ready = length >= MIN && length <= MAX && state === "idle";

  const send = async () => {
    if (!ready) return;
    setState("sending");
    setError(null);
    try {
      await postFeedback({ message, contact: contact.trim() || undefined, page });
      setState("done");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "의견을 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
      setState("idle");
    }
  };

  return (
    <ModalSheet label="의견 보내기" onClose={onClose} cls={cls} className="w-[min(26rem,100%)]">
      {state === "done" ? (
        <div className="flex flex-col items-center gap-2 py-3 text-center">
          <span className="text-[34px]" aria-hidden="true">
            🐾
          </span>
          <h2 className="text-[18px] font-bold">보내 주셔서 고마워요!</h2>
          <p className="text-[13px] text-[#6e6e73]">개발자 김재리가 꼼꼼히 읽어 볼게요.</p>
          <button type="button" onClick={onClose} className="mt-2 min-h-10 w-full rounded-[10px] bg-[#0071e3] text-[14px] font-semibold text-white">
            닫기
          </button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <div>
            <h2 className="text-[18px] font-bold">의견 보내기</h2>
            {/* 안내 문구는 문장마다 한 줄(문장 중간 줄바꿈 금지) */}
            <p className="mt-0.5 flex flex-col text-[13px] text-[#6e6e73]">
              <span>불편한 점, 있었으면 하는 기능을 알려 주세요.</span>
              <span>매일 아침 개발자 김재리에게 모아서 전달돼요.</span>
            </p>
          </div>
          <label htmlFor={`${id}-msg`} className="sr-only">
            의견
          </label>
          <textarea
            id={`${id}-msg`}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={MAX}
            rows={6}
            autoFocus
            placeholder="예: 동네 비교 기능이 있으면 좋겠어요."
            className="resize-none rounded-[12px] bg-white px-3 py-2.5 text-[15px] leading-relaxed shadow-[0_0_0_0.5px_rgba(0,0,0,0.12)] outline-none focus:shadow-[0_0_0_2px_#0071e3]"
          />
          <span className={`-mt-2 self-end text-[12px] tabular-nums ${length > 0 && length < MIN ? "text-[#b25000]" : "text-[#8e8e93]"}`}>
            {length > 0 && length < MIN ? `${MIN}자 이상 적어 주세요 · ` : ""}
            {length} / {MAX}
          </span>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-semibold">
              답장 받을 연락처 <span className="font-normal text-[#8e8e93]">(선택)</span>
            </span>
            <input
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              maxLength={200}
              autoComplete="email"
              placeholder="이메일 등 — 답장에만 씁니다"
              className="h-10 rounded-[10px] bg-white px-3 text-[15px] shadow-[0_0_0_0.5px_rgba(0,0,0,0.12)] outline-none focus:shadow-[0_0_0_2px_#0071e3]"
            />
          </label>
          {error && (
            <p role="alert" className="text-[13px] text-[#c4251b]">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="min-h-10 rounded-[10px] px-3 text-[14px] font-semibold text-[#3a3a3c]">
              취소
            </button>
            <button type="submit" disabled={!ready} className="min-h-10 rounded-[10px] bg-[#0071e3] px-4 text-[14px] font-semibold text-white disabled:opacity-40">
              {state === "sending" ? "보내는 중…" : "보내기"}
            </button>
          </div>
          <p className="text-[11px] leading-snug text-[#8e8e93]">
            보낸 의견과 연락처는 답변·서비스 개선에만 쓰고, 처리방침에 따라 보관합니다.
          </p>
        </form>
      )}
    </ModalSheet>
  );
}
