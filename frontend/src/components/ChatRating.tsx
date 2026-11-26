"use client";

import { useState } from "react";

import { ApiError, postChatRating } from "@/lib/api";

/** 👎일 때 고를 수 있는 이유(선택, 사용자가 적는 글 대신 고르기만 → 개인정보가 섞일 일이 적다) */
const REASONS = ["질문을 잘못 이해했어요", "숫자·계산이 이상해요", "설명이 부족해요", "너무 길어요"] as const;

/**
 * 상담 답 아래 👍/👎(상담 개선 5단계, 2026-11-27). 👍은 바로 보내고, 👎은 이유를 하나 고르거나 건너뛴다.
 * 다시 누르면 바뀐다(서버가 한 답에 한 줄로 고쳐 씀). 시간이 지나 대화가 사라진 답은 서버가 404로 알려 준다.
 */
export default function ChatRating({ conversationId, turn }: { conversationId: string; turn: number }) {
  const [rating, setRating] = useState<1 | -1 | null>(null);
  const [askingWhy, setAskingWhy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const send = async (r: 1 | -1, reason?: string) => {
    try {
      await postChatRating({ conversation_id: conversationId, turn, rating: r, reason });
      setRating(r);
      setNote(r === 1 ? "고마워요!" : "알려 주셔서 고마워요. 더 나아지게 할게요.");
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : "평가를 보내지 못했습니다.");
    }
  };

  const btn = (r: 1 | -1, label: string, icon: string) => (
    <button
      type="button"
      aria-pressed={rating === r}
      aria-label={label}
      title={label}
      onClick={() => {
        if (r === 1) {
          setAskingWhy(false);
          void send(1);
        } else {
          setAskingWhy(true);
        }
      }}
      className={`grid size-7 place-items-center rounded-full text-[14px] transition-colors ${
        rating === r ? "bg-[rgba(0,113,227,0.14)]" : "hover:bg-[rgba(118,118,128,0.12)]"
      }`}
    >
      <span aria-hidden="true">{icon}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1">
        <span className="mr-1 text-[12px] text-[#6e6e73]">이 답이 도움이 됐나요?</span>
        {btn(1, "도움이 됐어요", "👍")}
        {btn(-1, "아쉬워요", "👎")}
      </div>
      {askingWhy && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="아쉬운 점(선택)">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setAskingWhy(false);
                void send(-1, r);
              }}
              className="rounded-full bg-[rgba(118,118,128,0.1)] px-2.5 py-1 text-[12px] hover:bg-[rgba(118,118,128,0.18)]"
            >
              {r}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setAskingWhy(false);
              void send(-1);
            }}
            className="px-1.5 py-1 text-[12px] text-[#6e6e73] hover:text-[#1d1d1f]"
          >
            건너뛰기
          </button>
        </div>
      )}
      {note && <span role="status" className="text-[12px] text-[#6e6e73]">{note}</span>}
    </div>
  );
}
