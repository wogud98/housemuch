"use client";

import { useEffect, useRef, useState } from "react";

import Presence from "@/components/Presence";
import { useMediaQuery } from "@/lib/useMediaQuery";
import HatTile from "@/components/HatTile";
import { HAT_NAMES, type HatKey, jaeriSprite } from "@/lib/jaeriLook";
import { equipHat, useWardrobe } from "@/lib/wardrobe";

import { GESTURE_HINT_CLOSED, gestureHintPending } from "@/components/GestureHint";
import LoginLink from "@/components/LoginLink";
import ProviderLogo from "@/components/ProviderLogo";
import {
  assistantPose,
  clearUnreadReply,
  type JaeriPose,
  markChatActivity,
  POSE_ALT,
  poseForStage,
  formatHm,
  jaeriScale,
  nextQuotaReset,
  useChatActivity,
} from "@/lib/assistant";
import {
  type Antic,
  ANTIC_SPRITES,
  type AnticSprite,
  anticDuration,
  anticFrame,
  exercise,
  restSprite,
  feed,
  LINES,
  nextGapMs,
  parseWeight,
  pickAntic,
  pickLine,
  pickWalkTarget,
  SLIM,
  SPRITE_PX,
  SPRITE_SCALE,
  type WalkPlan,
  type Weight,
} from "@/lib/jaeriAntics";

// 처음 온 사람에게 말풍선을 먼저 띄운다(닫거나 물어보면 그 뒤로는 누를 때만).
// 지도 사용법 카드가 뜨는 기기는 카드를 닫은 뒤에 띄운다(같은 아래 가운데라 겹침)
const INTRO_KEY = "hm.jaeriIntroSeen";
const OLD_HIDDEN_KEY = "hm.jaeriHidden"; // 예전에 숨김을 저장하던 값(이제 숨김은 이 화면에서만, 새로고침하면 다시 보임)
// 재리 자리: 숨기거나 잠들어 그림 크기가 바뀌어도 옆 단추(홈·나침반·설정)가 움직이지 않게 늘 같은 크기
const SLOT = "relative hidden flex-none self-end sm:block"; // 크기는 창 크기 배율(jaeriScale)로 style에서
// 잠든 재리는 눕혀 그려 키가 62px라, 말풍선을 깨어 있을 때(110px) 기준으로 두면 붕 떠 보인다
// 오른쪽 클릭 놀이(사용자 요청 2026-11-24): 잠깐 다른 그림과 소품, 한마디를 보여 주고 원래대로
type Treat = "churu" | "play";
const TREAT_MS = 2800;
const TREATS: Record<Treat, { label: string; pose: JaeriPose }> = {
  churu: { label: "츄르 주기", pose: "sit" },
  play: { label: "놀아 주기", pose: "wave" },
};
// 몸무게(츄르 많이 먹으면 통통, 놀아 주면 빠짐)는 이 브라우저에 기억한다(lib/jaeriAntics)
const WEIGHT_KEY = "hm.jaeriWeight";
/** 말 고르기 난수(누를 때만 부름 — 렌더 중 호출이 아님을 린트가 알 수 있게 바깥에 둠) */
const randomLine = (lines: readonly string[]) => pickLine(lines, Math.random());
const EXAMPLE = "경기도 구리시, 생애최초, 모은 돈 1억 5천, 연봉 8천이면?";

function readFlag(storage: () => Storage, key: string): boolean {
  try {
    return storage().getItem(key) === "1";
  } catch {
    return false;
  }
}
function writeFlag(storage: () => Storage, key: string): void {
  try {
    storage().setItem(key, "1");
  } catch {
    // 저장소를 못 쓰면 이번 화면에서만
  }
}

/**
 * 상담 도우미 재리(옛 Office 도우미처럼). 아래 가운데 지도 단추 줄의 홈 버튼 왼쪽에 고정(사용자 결정 2026-11-24).
 * 누르면 레트로 말풍선이 열리고, 말풍선에 바로 질문을 쓰면 상담 패널이 열리며 이어서 답한다.
 * 재리를 누르지 않고 상담도 쓰지 않은 채 3분이 지나면 잠든다(누르면 깨고, 다시 3분 뒤 잠듦).
 */
/** 창 크기에 맞춘 재리 배율(창 크기가 바뀌면 다시 계산). 서버 그리기·첫 화면은 1배 */
function useJaeriScale(): number {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const update = () => setScale(jaeriScale(window.innerWidth, window.innerHeight));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return scale;
}

export default function JaeriAssistant({
  loggedIn,
  chatOpen,
  onAsk,
  onOpenChat,
}: {
  loggedIn: boolean;
  chatOpen: boolean; // 상담 패널이 보이는 중이면 새 답을 바로 본 것으로 친다
  onAsk: (question: string) => void;
  onOpenChat: () => void; // 느낌표가 떠 있을 때 재리를 누르면 상담 패널로
}) {
  const { lastActivity, remaining, unread, working, stage, hasHistory } = useChatActivity();
  useEffect(() => {
    if (chatOpen && unread) clearUnreadReply();
  }, [chatOpen, unread]);
  const alert = unread && !chatOpen && loggedIn;
  const [open, setOpen] = useState(false);
  const askInputRef = useRef<HTMLInputElement>(null);
  const scale = useJaeriScale();
  const chatOpenRef = useRef(chatOpen);
  useEffect(() => {
    chatOpenRef.current = chatOpen;
  }, [chatOpen]);
  const [hidden, setHidden] = useState(false);
  const [now, setNow] = useState(0); // 0: 아직 화면이 뜨기 전(서버 화면과 같게 "깨어 있음")
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false); // 오른쪽 클릭 메뉴
  const slotRef = useRef<HTMLDivElement>(null);
  const [treat, setTreat] = useState<{ kind: Treat; at: number; say: string } | null>(null);
  useEffect(() => {
    if (!treat) return;
    const t = window.setTimeout(() => setTreat(null), TREAT_MS);
    return () => window.clearTimeout(t);
  }, [treat]);
  useEffect(() => {
    if (!menu) return;
    const off = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      setMenu(false);
    };
    window.addEventListener("pointerdown", off);
    window.addEventListener("keydown", off);
    return () => {
      window.removeEventListener("pointerdown", off);
      window.removeEventListener("keydown", off);
    };
  }, [menu]);
  // 로그인 전에 재리를 누르면 큰 말풍선 대신 잠깐 뜨는 작은 말풍선(첫 인사만 큰 말풍선)
  const [nudge, setNudge] = useState(0);
  // 휴대폰 너비(640px 미만)에서는 재리를 CSS로 숨기므로, 그때 열려 있던 말풍선·메뉴는 닫는다
  // (닫지 않으면 창을 넓혔을 때 옛 말풍선이 되살아남, 2026-11-26 검토)
  const phone = useMediaQuery("(max-width: 639px)");
  if (phone && (open || menu)) {
    setOpen(false);
    setMenu(false);
  }
  // 상담 창이 열리면 말풍선·메뉴·안내를 닫는다(숨기기만 하면 창을 닫은 뒤 옛 말풍선이 되살아남, 2026-11-26 검토)
  const [wasChatOpen, setWasChatOpen] = useState(chatOpen);
  if (wasChatOpen !== chatOpen) {
    setWasChatOpen(chatOpen);
    if (chatOpen) {
      setOpen(false);
      setMenu(false);
      setNudge(0);
    }
  }
  useEffect(() => {
    if (!nudge) return;
    const t = window.setTimeout(() => setNudge(0), 2600);
    return () => window.clearTimeout(t);
  }, [nudge]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        window.localStorage.removeItem(OLD_HIDDEN_KEY);
      } catch {
        // 무시
      }
      setNow(Date.now());
    }, 1200);
    if (readFlag(() => window.localStorage, INTRO_KEY)) return () => window.clearTimeout(t);
    let greet = 0;
    const later = () => {
      greet = window.setTimeout(() => !chatOpenRef.current && setOpen(true), 600);
    };
    // 지도가 먼저 뜨고, 사용법 카드가 있으면 그걸 닫은 뒤에 인사
    const first = window.setTimeout(() => {
      if (gestureHintPending()) window.addEventListener(GESTURE_HINT_CLOSED, later, { once: true });
      else if (!chatOpenRef.current) setOpen(true); // 상담 창이 이미 열려 있으면 인사하지 않음
    }, 1300);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(first);
      window.clearTimeout(greet);
      window.removeEventListener(GESTURE_HINT_CLOSED, later);
    };
  }, []);

  // 잠들 시각을 알기 위해 10초마다 시계를 본다(그림 하나 바꾸는 데 충분)
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(t);
  }, []);

  const restPose = assistantPose({ loggedIn, remaining, idleMs: now - lastActivity });
  // 답을 만드는 동안은 잠들지 않고 단계별 그림(생각·자료 읽기·메모)
  const pose: JaeriPose = treat ? TREATS[treat.kind].pose : working && loggedIn ? poseForStage(stage) : restPose;
  // 혼자 놀기(사용자 요청 2026-11-26, lib/jaeriAntics): 깨어 앉아 있고 한가할 때만 자주. 말풍선·메뉴·상담 창이
  // 열려 있거나, 움직임 줄이기 설정이면 하지 않는다. 츄르를 많이 먹으면 통통(놀아 주면 빠짐)
  const [weight, setWeight] = useState<Weight>(SLIM);
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        setWeight(parseWeight(JSON.parse(window.localStorage.getItem(WEIGHT_KEY) ?? "null")));
      } catch {
        // 저장소를 못 쓰면 날씬한 채로
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  const changeWeight = (w: Weight) => {
    setWeight(w);
    try {
      window.localStorage.setItem(WEIGHT_KEY, JSON.stringify(w));
    } catch {
      // 저장소를 못 쓰면 이번 화면에서만
    }
  };
  const fat = weight.chubby;
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const idle = pose === "sit" && loggedIn && !open && !menu && !chatOpen && !hidden && !phone && !reduceMotion;
  const [antic, setAntic] = useState<{ kind: Antic; start: number; r: number; plan: WalkPlan | null } | null>(null);
  const [tick, setTick] = useState(0); // 놀이 중 그림을 바꾸려고 다시 그리는 시각
  if (antic && !idle) setAntic(null); // 말을 걸거나 잠들면 바로 멈춘다
  useEffect(() => {
    if (!idle || antic) return;
    const t = window.setTimeout(() => {
      if (document.visibilityState !== "visible") return; // 안 보는 탭에서는 놀지 않는다
      const start = performance.now();
      const kind = pickAntic(Math.random(), fat);
      let plan: WalkPlan | null = null;
      const slot = slotRef.current?.getBoundingClientRect();
      if (kind === "walk" && slot) {
        // 걷는 그림 크기로 지금 자리(자리 오른쪽 아래에 붙음)를 잡고 화면 아무 곳(사선 포함)으로
        const w = SPRITE_PX.walk_1[0] * SPRITE_SCALE * scale;
        const h = SPRITE_PX.walk_1[1] * SPRITE_SCALE * scale;
        const home = { left: slot.right - w, top: slot.bottom - h, width: w, height: h };
        plan = pickWalkTarget(Math.random(), Math.random(), home, { width: window.innerWidth, height: window.innerHeight });
      }
      setAntic({ kind, start, r: Math.random(), plan });
      setTick(start);
    }, nextGapMs(Math.random()));
    return () => window.clearTimeout(t);
  }, [idle, antic, fat, scale]);
  useEffect(() => {
    if (!antic) return;
    let raf = 0;
    const step = () => {
      const t = performance.now();
      if (t - antic.start >= anticDuration(antic.kind, antic.plan)) {
        setAntic(null);
        return;
      }
      setTick(t);
      raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [antic]);
  const frame = antic ? anticFrame(antic.kind, tick - antic.start, fat, antic.r, antic.plan) : null;
  // 지금 보일 그림: 깨어 앉아 있으면(츄르 먹는 중 포함) 새 그림 묶음(놀이 그림 또는 몸무게에 맞는 평소 그림), 그 밖엔 원래 자세
  const sprite: AnticSprite | null = pose === "sit" ? restSprite(frame?.sprite ?? null, fat) : null;
  const spriteSize = sprite ? SPRITE_PX[sprite] : null;
  // 쓴 모자의 그림(옷장, lib/jaeriLook). 모자별 그림이 없으면 지금 그림·크기 규칙 그대로
  const wardrobe = useWardrobe();
  const hat = wardrobe?.equipped ?? null;
  const look = jaeriSprite(hat, sprite ?? pose);
  // 그림을 미리 받아 둔다(처음 놀 때·모자를 바꿀 때 깜빡이지 않게)
  useEffect(() => {
    for (const n of ANTIC_SPRITES) new Image().src = jaeriSprite(hat, n).src;
  }, [hat]);

  // 말풍선을 열어 둔 채 오래 두면 닫고 잠든다. 로그인 전에는 늘 자고 있으니 잠꼬대 말풍선은 그대로 둔다
  const asleep = pose === "sleep" && loggedIn;
  useEffect(() => {
    if (!asleep || !open) return;
    const t = window.setTimeout(() => setOpen(false), 0);
    return () => window.clearTimeout(t);
  }, [asleep, open]);
  // 말풍선 밖을 누르거나(지도 클릭·다른 단추) 휠로 지도를 움직이거나 Esc를 누르면 닫는다(사용자 요청 2026-11-24)
  useEffect(() => {
    if (!open) return;
    const shut = () => {
      setOpen(false);
      writeFlag(() => window.localStorage, INTRO_KEY);
    };
    const outside = (e: Event) => {
      if (e.target instanceof Node && slotRef.current?.contains(e.target)) return;
      shut();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") shut();
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("wheel", outside, { capture: true, passive: true });
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("wheel", outside, true);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  if (hidden)
    return (
      <div className={SLOT}>
      <button
        type="button"
        onClick={() => {
          markChatActivity();
          setNow(Date.now());
          setHidden(false);
        }}
        aria-label="재리 부르기"
        title="재리 부르기"
        className="hm-glass hm-sheet-enter absolute bottom-0 right-0 grid size-11 place-items-center overflow-hidden rounded-full"
      >
        {/* 숨긴 재리도 쓴 모자 그대로(사용자 요청 2026-11-28): 모자마다 있는 인사 그림 */}
        {/* eslint-disable-next-line @next/next/no-img-element -- 정적 내보내기 */}
        <img src={jaeriSprite(hat, "wave").src} alt="" className="mt-3 h-[44px] w-auto" />
      </button>
      </div>
    );

  const wake = () => {
    markChatActivity();
    setNow(Date.now());
  };
  const give = (kind: Treat) => {
    setMenu(false);
    setOpen(false);
    setNudge(0);
    if (loggedIn) markChatActivity(); // 로그인 전에는 잠깐 깨서 먹고/놀고 다시 잔다
    setNow(() => Date.now());
    let say: string;
    if (kind === "churu") {
      const fed = feed(weight);
      if (!fed.ok) return; // 통통하면 못 먹는다(메뉴에서도 막혀 있음)
      changeWeight(fed.weight);
      say = randomLine(fed.becameChubby ? LINES.becameChubby : LINES.churu);
    } else {
      const ran = exercise(weight);
      changeWeight(ran.weight);
      say = randomLine(ran.slimmed ? LINES.slimmed : weight.chubby ? LINES.playChubby : LINES.play);
    }
    setTreat((t) => ({ kind, at: (t?.at ?? 0) + 1, say }));
  };
  const close = () => {
    setOpen(false);
    writeFlag(() => window.localStorage, INTRO_KEY);
  };
  const submit = () => {
    const q = text.trim();
    if (!q) return;
    setText("");
    close();
    onAsk(q);
  };

  return (
    // 상담 창이 열려 있으면 지도 위 재리는 숨긴다(사용자 요청 2026-11-26). 자리는 남겨 옆 단추가 움직이지 않게
    <div
      ref={slotRef}
      // 상담 창과 같은 0.45초로 흐려지며 숨고 나타난다(예전엔 뚝 사라짐, 2026-11-26)
      className={`${SLOT} transition-opacity duration-[450ms] ease-[var(--hm-ease-in-out)] motion-reduce:transition-none ${chatOpen ? "pointer-events-none opacity-0" : "opacity-100"}`}
      inert={chatOpen} // 숨긴 동안 키보드·화면 낭독기도 닿지 않게(aria-hidden만으로는 Tab이 들어감)
      style={{ width: 104 * scale, height: 110 * scale }}
    >
      {/* 말풍선·메뉴·한마디: 들어오고 나가는 움직임(Presence, 2026-11-26) */}
      <Presence
        value={open || null}
        render={(_, cls) => (
        <section
          aria-label="재리"
          className={`${cls} hm-retro-bubble absolute w-[19rem] text-[14px] text-[#1d1d1f] hm-retro-bubble-left left-0`}
          // 잠든 재리는 눕혀 그려 키가 62px라 깨어 있을 때(110px) 기준으로 두면 붕 떠 보인다. 둘 다 크기 배율을 따른다
          style={{ bottom: pose === "sleep" ? 72 * scale : `calc(100% + 10px)` }}
        >
          <button
            type="button"
            onClick={close}
            aria-label="말풍선 닫기"
            className="absolute right-1.5 top-1 grid size-6 place-items-center rounded text-[15px] text-[#6e6e73] hover:text-[#1d1d1f]"
          >
            ×
          </button>
          {!loggedIn ? (
            <>
              <b className="block text-[15px]">쿨쿨… 음냐, 저는 재리예요…</b>
              <p className="mt-1 flex flex-col text-[13px]">
                <span>로그인하면 깨어나서 부동산 AI 상담을 해 드려요.</span>
                <span>대출 한도, 전세, 살 수 있는 집값을 물어보세요.</span>
              </p>
              <div className="mt-2.5 flex justify-end gap-2">
                <LoginLink provider="google" className="hm-retro-btn hm-retro-btn-google">
                  <ProviderLogo provider="google" size={14} />
                  Google
                </LoginLink>
                <LoginLink provider="kakao" className="hm-retro-btn hm-retro-btn-kakao">
                  <ProviderLogo provider="kakao" size={14} />
                  카카오
                </LoginLink>
              </div>
            </>
          ) : remaining === 0 ? (
            <>
              <b className="block text-[15px]">쿨쿨…</b>
              <p className="mt-1 flex flex-col text-[13px]">
                <span>질문을 다 썼어요.</span>
                <span>{formatHm(nextQuotaReset())}에 다시 만나요.</span>
              </p>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <b className="block text-[15px]">무엇을 도와 드릴까요?</b>
              {/* 글이 있으면 오른쪽에 지우기(×): 예시를 채운 뒤 비우고 직접 쓰기 쉽게(사용자 요청 2026-11-26) */}
              <div className="relative mt-2">
                <input
                  ref={askInputRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={500}
                  placeholder="예: 구리시, 모은 돈 1억 5천이면?"
                  aria-label="재리에게 물어보기"
                  className="h-9 w-full rounded border-[1.5px] border-[#c9c2a8] bg-white pl-2 pr-8 text-[13px] outline-none focus:border-[#1d1d1f]"
                />
                {text && (
                  <button
                    type="button"
                    onClick={() => {
                      setText("");
                      askInputRef.current?.focus();
                    }}
                    aria-label="입력 지우기"
                    title="지우기"
                    className="hm-sheet-enter absolute right-1 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-[#6e6e73] hover:bg-[rgba(0,0,0,0.06)] hover:text-[#1d1d1f]"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                )}
              </div>
              <div className="mt-2.5 flex justify-between gap-2">
                <button type="button" onClick={() => setText(EXAMPLE)} className="hm-retro-btn">
                  예시 보기
                </button>
                <button type="submit" disabled={!text.trim()} className="hm-retro-btn hm-retro-btn-go disabled:opacity-50">
                  물어보기 ↵
                </button>
              </div>
            </form>
          )}
          <button
            type="button"
            onClick={() => {
              close();
              setHidden(true);
            }}
            className="mt-2 text-[11px] text-[#6e6e73] underline-offset-2 hover:underline"
          >
            재리 숨기기(작은 버튼으로 다시 부를 수 있어요)
          </button>
        </section>
        )}
      />
      <Presence
        value={menu || null}
        render={(_, cls) => (
        <div
          role="menu"
          aria-label="재리와 놀기"
          onPointerDown={(e) => e.stopPropagation()}
          className={`${cls} hm-retro-bubble absolute -left-4 flex flex-col gap-1`}
          style={{ bottom: pose === "sleep" ? 72 * scale : "calc(100% + 10px)" }}
        >
          {(Object.keys(TREATS) as Treat[]).map((k) => {
            const full = k === "churu" && fat; // 통통하면 츄르를 못 준다(사용자 결정 2026-11-26)
            return (
              <button
                key={k}
                type="button"
                role="menuitem"
                disabled={full}
                title={full ? "배불러서 못 먹어요 · 놀아 주면 살이 빠져요" : undefined}
                onClick={() => give(k)}
                className="hm-retro-btn justify-start whitespace-nowrap disabled:opacity-45"
              >
                {TREATS[k].label}
                {full && <span className="ml-1 text-[11px] font-normal">(배불러요)</span>}
              </button>
            );
          })}
          {/* 옷 입히기(옷장, specs/002 AC-4.1): 얻은 모자와 벗기기 */}
          {wardrobe && wardrobe.hats.some((h) => h.owned) && (
            // 모자마다 단추 한 줄은 너무 길어(사용자 의견 2026-11-28) 작은 그림 칸 격자로, 이름은 마우스를 올리면
            <div role="group" aria-label="옷 입히기" className="mt-1 flex flex-col gap-1 border-t border-dashed border-[#1d1d1f]/25 pt-1.5">
              <span className="px-1 text-[11px] font-bold text-[#6e6e73]">옷 입히기</span>
              {/* 칸 너비는 그림 크기 그대로(1fr이면 메뉴 폭에 눌려 칸이 겹쳤다, QA 2026-11-28), 메뉴가 4칸 폭으로 넓어진다 */}
              <span className="grid grid-cols-[repeat(4,max-content)] gap-1">
                {[null, ...wardrobe.hats.filter((h) => h.owned)].map((h) => {
                  const k = h?.key ?? null;
                  const on = wardrobe.equipped === k;
                  return (
                    <button
                      key={k ?? "basic"}
                      type="button"
                      role="menuitemradio"
                      aria-checked={on}
                      aria-label={HAT_NAMES[(k ?? "basic") as HatKey]}
                      title={HAT_NAMES[(k ?? "basic") as HatKey]}
                      onClick={() => {
                        setMenu(false);
                        void equipHat(k);
                      }}
                      className={`rounded-[2px] ${on ? "outline outline-[2px] outline-offset-1 outline-[#c2ff2e]" : ""}`}
                    >
                      <HatTile hat={k ?? "basic"} tier={h?.tier ?? "stray"} size={22} />
                    </button>
                  );
                })}
              </span>
            </div>
          )}
        </div>
        )}
      />
      <Presence
        value={treat && !open && !menu ? treat : null}
        render={(t, cls) => (
          <p
            key={t.at}
            role="status"
            className={`${cls} hm-retro-bubble hm-retro-bubble-left absolute bottom-[calc(100%+10px)] -left-6 whitespace-nowrap text-[13px] font-semibold text-[#1d1d1f]`}
          >
            {t.say}
          </p>
        )}
      />
      <Presence
        value={frame?.say && !open && !treat ? frame.say : null}
        render={(say, cls) => (
          <p
            role="status"
            className={`${cls} hm-retro-bubble hm-retro-bubble-left absolute bottom-[calc(100%+10px)] -left-2 whitespace-nowrap text-[13px] font-semibold text-[#1d1d1f]`}
          >
            {say}
          </p>
        )}
      />
      <Presence
        value={nudge > 0 && !open && !treat ? nudge : null}
        render={(n, cls) => (
          <p
            key={n}
            role="status"
            className={`${cls} hm-retro-bubble hm-retro-bubble-left absolute -left-6 whitespace-nowrap text-[13px] font-semibold text-[#1d1d1f]`}
            style={{ bottom: 72 * scale }}
          >
            로그인이 필요하다냥
          </p>
        )}
      />
      <button
        type="button"
        onClick={() => {
          wake();
          if (alert) {
            setOpen(false);
            onOpenChat();
          } else if (open) close();
          else if (!loggedIn) setNudge(Date.now());
          // 질문을 다 써 잠든 재리, 또는 이미 나눈 대화가 있으면: 도움 창 대신 상담 패널(지난 대화·남은 수)을 연다.
          // "무엇을 도와 드릴까요?" 창은 대화가 없을 때만(사용자 결정 2026-11-27)
          else if (remaining === 0 || hasHistory) onOpenChat();
          else setOpen(true);
        }}
        onContextMenu={(e) => {
          e.preventDefault(); // 브라우저 메뉴 대신 재리 놀이 메뉴
          setOpen(false);
          setNudge(0);
          setMenu((m) => !m);
        }}
        aria-expanded={open}
        aria-label={alert ? "상담 답이 왔어요. 상담 열기" : pose === "sleep" ? "잠든 재리 깨우기" : "재리에게 물어보기"}
        title={pose === "sleep" ? "쿨쿨… 누르면 깨요" : "재리에게 물어보기"}
        className="group absolute bottom-0 right-0 block select-none"
        // 걷기: 화면 아무 곳으로(사선 포함). 위치는 화면 px 그대로(창 배율은 목표를 고를 때 이미 반영)
        style={frame && (frame.x !== 0 || frame.y !== 0) ? { translate: `${frame.x}px ${frame.y}px` } : undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 정적 내보내기라 이미지 최적화 서버가 없다 */}
        <img
          // 자세(앉음·잠·생각 등)가 바뀔 때만 새로 붙인다. 놀이의 시작·끝·그림 바꿈은 같은 요소에서 그림만 바꾼다
          // (예전엔 놀이마다 새로 붙여 걷기·그루밍·꼬리가 끝날 때 나타나는 움직임이 다시 돌아 반짝였다, 사용자 보고 2026-11-27)
          key={pose}
          data-dock-body // 범례가 겹침을 잴 때 빈 자리 말고 실제 그림 크기로(lib/dockLayout)
          src={look.src}
          alt={antic ? "혼자 노는 재리" : fat && pose === "sit" ? "통통해진 재리" : POSE_ALT[pose]}
          draggable={false}
          // 크기는 창 크기 배율로 직접(zoom은 브라우저마다 달라 2026-11-26 크기가 안 바뀐다는 의견 → 너비·높이를 계산해 지정)
          style={{
            ...(look.size
              ? { width: look.size[0] * scale, height: look.size[1] * scale }
              : spriteSize
              ? { width: spriteSize[0] * SPRITE_SCALE * scale, height: spriteSize[1] * SPRITE_SCALE * scale }
              : pose === "sleep"
                ? { width: 150 * scale, height: 62 * scale }
                : { width: 96 * scale, height: 110 * scale }),
            scale: frame?.flip ? "-1 1" : undefined, // 걷기 그림은 오른쪽을 봐서, 왼쪽으로 갈 때 뒤집는다
          }}
          className={`hm-jaeri pointer-events-none object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.22)] transition-transform duration-300 group-hover:-translate-y-1 ${treat?.kind === "play" ? "hm-hop" : ""}`}
        />
        {treat?.kind === "churu" && <ChuruStick />}
        {treat?.kind === "play" && <FeatherToy />}
        {/* 답 만드는 중·답 왔음·잠: 바깥 상자가 들어오고 나가는 움직임, 안쪽은 원래의 반복 움직임 */}
        <Presence
          value={working && loggedIn && !alert ? "working" : null}
          render={(_, cls) => (
            <span className={`${cls} absolute -top-8 left-1/2 -translate-x-1/2`}>
              <span
                role="status"
                aria-label="재리가 답을 만드는 중"
                title="답을 만드는 중"
                className="hm-retro-bubble hm-retro-bubble-mini flex items-center gap-1 !px-2 !py-1.5"
              >
                {[0, 1, 2].map((i) => (
                  <span key={i} className="hm-typing size-1.5 rounded-full bg-[#1d1d1f]" style={{ animationDelay: `${i * 0.18}s` }} />
                ))}
              </span>
            </span>
          )}
        />
        <Presence
          value={alert ? "alert" : null}
          render={(_, cls) => (
            <span aria-hidden="true" className={`${cls} absolute left-1/2 -translate-x-1/2 ${pose === "sleep" ? "-top-12" : "-top-8"}`}>
              <span className="hm-alert grid h-7 w-5 place-items-center rounded-[5px] border-2 border-[#1d1d1f] bg-[#ff3b30] text-[17px] font-black leading-none text-white shadow-[2px_2px_0_rgba(0,0,0,0.25)]">
                !
              </span>
            </span>
          )}
        />
        <Presence
          value={pose === "sleep" ? "sleep" : null}
          render={(_, cls) => (
            <span aria-hidden="true" className={`${cls} absolute -top-3 right-3`}>
              <span className="hm-zzz block text-[13px] font-extrabold text-[#8e8e93]">
                Z<span className="text-[10px]">z</span>
              </span>
            </span>
          )}
        />
      </button>
    </div>
  );
}


/** 츄르(짜 먹는 간식) 픽셀 소품: 재리 입가 오른쪽 */
function ChuruStick() {
  return (
    <svg
      aria-hidden="true"
      width="34"
      height="16"
      viewBox="0 0 17 8"
      shapeRendering="crispEdges"
      className="hm-treat pointer-events-none absolute right-[-22px] top-[44px] origin-left"
    >
      <path d="M0 3h2v2H0z" fill="#ffb347" />
      <path d="M2 1h13v6H2z" fill="#1d1d1f" />
      <path d="M3 2h11v4H3z" fill="#fff8e1" />
      <path d="M5 3h5v2H5z" fill="#ff7a2f" />
      <path d="M15 2h2v4h-2z" fill="#c2ff2e" />
    </svg>
  );
}

/** 낚싯대 깃털 장난감 픽셀 소품: 재리 오른쪽 위에서 흔들림 */
function FeatherToy() {
  return (
    <svg
      aria-hidden="true"
      width="44"
      height="56"
      viewBox="0 0 11 14"
      shapeRendering="crispEdges"
      className="hm-toy pointer-events-none absolute right-[-34px] top-[-6px]"
    >
      <path d="M10 0h1v1h-1zM9 1h1v1H9zM8 2h1v1H8z" fill="#8e5a2b" />
      <path d="M7 3h1v5H7z" fill="#6e6e73" />
      <path d="M5 8h4v1H5zM4 9h6v2H4zM5 11h4v1H5zM6 12h2v2H6z" fill="#1d1d1f" />
      <path d="M5 9h4v2H5zM6 11h2v1H6z" fill="#c2ff2e" />
      <path d="M6 12h1v1H6z" fill="#ff7a2f" />
    </svg>
  );
}
