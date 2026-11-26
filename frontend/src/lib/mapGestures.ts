/**
 * 마우스 동작(사용자 요청 2026-11-23):
 * - 왼쪽 더블클릭(지역 위): 그 지역이 화면에 꽉 차게 확대
 * - 오른쪽 한 번: 선택 해제 / 두 번: 이전 화면으로 / 세 번: 첫 화면(한반도 전체)
 * 오른쪽 클릭은 몇 번 눌렀는지 알아야 하므로, 마지막 클릭 뒤 잠깐(RIGHT_CLICK_WINDOW_MS) 기다렸다가 한 번에 처리한다.
 */
export const RIGHT_CLICK_WINDOW_MS = 300;
export const HISTORY_LIMIT = 20;

export type RightClickAction = "deselect" | "back" | "reset";

export function rightClickAction(count: number): RightClickAction {
  if (count >= 3) return "reset";
  if (count === 2) return "back";
  return "deselect";
}

export interface CameraState {
  center: [number, number];
  zoom: number;
  bearing: number;
}

/** 되돌아갈 때 함께 되살릴 선택(지역·단지). 없으면 카메라만 되돌린다 */
export interface SelectionState {
  code: string | null;
  name?: string | null; // 그 지역 이름(되돌아갈 때 이름도 함께 되살림)
  complexId: number | null;
  scroll?: number; // 그때 지역 패널 본문의 스크롤 위치
  myPage?: boolean; // 마이페이지가 열려 있었나(즐겨찾기에서 이동한 뒤 "‹ 이전"으로 돌아오게)
}

/**
 * 이전 화면 기록(최근 것부터 꺼낸다). 너무 쌓이지 않게 최대 개수만 남긴다.
 * 2026-11-26: 거래 목록에서 단지로 넘어간 뒤 되돌아갈 때 지역 선택도 되살리려고 선택을 함께 담을 수 있게 했다.
 */
export class ViewHistory {
  private stack: { camera: CameraState; sel?: SelectionState }[] = [];

  push(c: CameraState, sel?: SelectionState): void {
    this.stack.push({ camera: c, sel });
    if (this.stack.length > HISTORY_LIMIT) this.stack.shift();
  }

  pop(): CameraState | undefined {
    return this.stack.pop()?.camera;
  }

  /** 카메라와 (있으면) 그때의 선택 */
  popEntry(): { camera: CameraState; sel?: SelectionState } | undefined {
    return this.stack.pop();
  }

  clear(): void {
    this.stack = [];
  }

  get size(): number {
    return this.stack.length;
  }
}

type Position = number[];
type Coords = Position | Coords[];

/** GeoJSON 선·면 좌표의 경계 상자 [서, 남, 동, 북]. 좌표가 없으면 null */
export function boundsOf(geometry: { coordinates: unknown } | null): [number, number, number, number] | null {
  if (!geometry) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  const walk = (c: Coords) => {
    if (typeof c[0] === "number") {
      const [x, y] = c as Position;
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
      return;
    }
    for (const child of c as Coords[]) walk(child);
  };
  walk(geometry.coordinates as Coords);
  return Number.isFinite(w) ? [w, s, e, n] : null;
}

/**
 * 지역을 화면에 꽉 채울 때의 여백: 지도를 가리는 패널(오른쪽 패널 또는 휴대폰의 아래 시트)을 피한다.
 * 예전엔 창 폭으로 짐작했다(640px 이상이면 오른쪽 440px). 이제 패널의 실제 자리를 재서 그 쪽만 비운다(2026-11-26).
 * 패널이 창 폭의 60%를 넘으면 아래 시트로 보고 아래를, 아니면 오른쪽을 비운다.
 */
export function paddingAvoiding(
  view: { width: number; height: number },
  cover: { left: number; top: number; width: number } | null,
  gap = 24,
): { top: number; bottom: number; left: number; right: number } {
  const pad = { top: 90, bottom: 60, left: 60, right: 60 };
  if (!cover) return pad;
  if (cover.width > view.width * 0.6) return { ...pad, bottom: Math.max(pad.bottom, view.height - cover.top + gap) };
  return { ...pad, right: Math.max(pad.right, view.width - cover.left + gap) };
}
