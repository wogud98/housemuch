"use client";

import { useEffect } from "react";

const KEY = "hm.panelWidth";
export const PANEL_MIN = 400; // 기본 폭(25rem): 거래 줄의 날짜·면적·층이 한 줄에 들어가게(2026-11-26, 23.75rem에서 넓힘)
/** 오른쪽 패널(지역·단지) 폭: 사용자가 끈 폭(--hm-panel-w), 없으면 기본 25rem. 창보다 넓어지지 않게 */
export const PANEL_WIDTH_CLASS = "sm:w-[var(--hm-panel-w,25rem)] sm:max-w-[calc(100vw-2rem)]";
/** 화면 오른쪽 끝에서 오른쪽 패널 왼쪽 가장자리까지(CSS 값, 컴퓨터 화면): 오른쪽 여백(right-4) + 패널 폭(위 PANEL_WIDTH_CLASS와 같은 규칙). 패널 옆에 붙는 미니맵이 쓴다 */
export const PANEL_LEFT_EDGE = "calc(1rem + min(var(--hm-panel-w, 25rem), 100vw - 2rem))";
const RIGHT_GAP = 16; // 패널 오른쪽 여백(right-4)

function maxWidth(): number {
  return Math.max(PANEL_MIN, Math.min(760, Math.round(window.innerWidth * 0.6)));
}

function apply(px: number | null): void {
  const root = document.documentElement;
  if (px == null) root.style.removeProperty("--hm-panel-w");
  else root.style.setProperty("--hm-panel-w", `${px}px`);
}

/** 저장해 둔 패널 폭을 처음 한 번 적용(지도 화면이 부른다) */
export function useSavedPanelWidth(): void {
  useEffect(() => {
    try {
      const v = Number(window.localStorage.getItem(KEY));
      if (v >= PANEL_MIN) apply(Math.min(v, maxWidth()));
    } catch {
      // 저장소를 못 쓰면 기본 폭
    }
  }, []);
}

/**
 * 오른쪽 패널 왼쪽 가장자리의 폭 조절 손잡이(사용자 요청 2026-11-26). 세로 전체가 잡히는 얇은 띠에 ‹ 표시.
 * 끌면 폭이 바뀌고(380px~화면의 60%, 최대 760px) 이 브라우저에 기억한다. 두 번 누르면 기본 폭. 키보드: ←/→ 로 20px씩.
 * 컴퓨터 화면에서만(휴대폰은 패널이 아래에서 올라와 폭 조절이 없다).
 */
export default function PanelResizer() {
  // 끄는 도중 패널이 닫혀도 커서가 ↔로 남지 않게
  useEffect(() => () => {
    document.body.style.cursor = "";
  }, []);
  const save = (px: number | null) => {
    try {
      if (px == null) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, String(px));
    } catch {
      // 무시
    }
  };
  const current = () => {
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hm-panel-w"));
    return Number.isFinite(v) ? v : PANEL_MIN;
  };
  const set = (px: number) => {
    const w = Math.round(Math.min(maxWidth(), Math.max(PANEL_MIN, px)));
    apply(w);
    return w;
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="패널 폭 조절(끌거나 ←→ 키, 두 번 누르면 기본 폭)"
      aria-valuemin={PANEL_MIN}
      tabIndex={0}
      title="끌어서 패널 폭 조절 · 두 번 누르면 기본 폭"
      onPointerDown={(e) => {
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        document.body.style.cursor = "ew-resize";
        let last = current();
        const move = (ev: PointerEvent) => {
          last = set(window.innerWidth - ev.clientX - RIGHT_GAP);
        };
        // 끌기가 끝나는 모든 경우에 정리한다: 손 뗌·취소·포인터를 잃음(창 밖에서 뗌, 패널이 다시 그려짐)·창 전환.
        // 예전엔 손 뗌·취소만 봐서, 다른 식으로 끝나면 화면 전체 커서가 ↔로 남았다(사용자 보고 2026-11-27)
        const end = () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", end);
          el.removeEventListener("pointercancel", end);
          el.removeEventListener("lostpointercapture", end);
          window.removeEventListener("blur", end);
          document.body.style.cursor = "";
          save(last);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", end);
        el.addEventListener("pointercancel", end);
        el.addEventListener("lostpointercapture", end);
        window.addEventListener("blur", end);
      }}
      onDoubleClick={() => {
        apply(null);
        save(null);
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        save(set(current() + (e.key === "ArrowLeft" ? 20 : -20)));
      }}
      className="group absolute inset-y-0 left-0 z-10 hidden w-4 cursor-ew-resize touch-none items-center justify-center outline-none sm:flex"
    >
      <span
        aria-hidden="true"
        className="grid h-14 w-3.5 place-items-center text-[18px] font-bold leading-none text-[#6e6e73] transition-colors duration-150 group-hover:text-[#0058b0] group-focus-visible:text-[#0058b0]"
      >
        ‹
      </span>
    </div>
  );
}
