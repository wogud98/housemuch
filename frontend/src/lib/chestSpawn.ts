/**
 * 보물상자가 나타나는 규칙(순수 함수, specs/002 Q2, 사용자 결정 2026-11-27).
 * - 단지 단계(확대 14 이상)에서 화면이 보이고 최근 30초 안에 지도를 움직인 동안만 "둘러본 시간"을 센다
 *   (지도를 마구 움직여 얻지 못하게 멈출 때마다가 아니라 시간으로)
 * - 2분 쌓일 때마다 한 번 30% 확률로 띄운다. 한 번에 1개, 60초가 지나거나 화면 밖으로 나가면 사라진다
 * - 열 수 있을 때만: 로그인, 오늘 남은 횟수, 10분 대기 끝, 다 모으지 않음(서버가 다시 확인한다)
 */
export const MIN_ZOOM = 14;
export const ACTIVE_WINDOW_MS = 30_000;
export const BROWSE_EVERY_MS = 2 * 60_000;
export const CHANCE = 0.3;
export const LIFETIME_MS = 60_000;

export interface Browse {
  activeMs: number; // 쌓인 둘러본 시간
  lastAt: number | null; // 마지막으로 센 때
}

export const FRESH: Browse = { activeMs: 0, lastAt: null };

/** 시간을 더하고, 2분을 넘길 때마다 roll(확률을 굴릴 때)을 알린다 */
export function tick(
  b: Browse,
  now: number,
  view: { zoom: number; lastMoveAt: number | null; visible: boolean },
): { browse: Browse; roll: boolean } {
  const active =
    view.visible && view.zoom >= MIN_ZOOM && view.lastMoveAt != null && now - view.lastMoveAt <= ACTIVE_WINDOW_MS;
  const add = active && b.lastAt != null ? Math.min(now - b.lastAt, ACTIVE_WINDOW_MS) : 0;
  const activeMs = b.activeMs + add;
  const roll = Math.floor(activeMs / BROWSE_EVERY_MS) > Math.floor(b.activeMs / BROWSE_EVERY_MS);
  return { browse: { activeMs, lastAt: now }, roll };
}

/** 지금 상자를 열 수 있는가(옷장 값 기준) */
export function canOpen(
  w: { odds: Record<string, number>; opens_left: number; next_open_at: string | null } | null | undefined,
  now: number,
): boolean {
  return (
    !!w &&
    Object.keys(w.odds).length > 0 &&
    w.opens_left > 0 &&
    (w.next_open_at == null || Date.parse(w.next_open_at) <= now)
  );
}
