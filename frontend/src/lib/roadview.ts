/**
 * 로드뷰 단추를 보일지(사용자 결정 2026-11-26: 지금은 막아 둠).
 * 카카오 공개 링크로는 단지 쪽을 바라보게 할 수 없어서, 카카오 지도 JavaScript 키를 받아 사이트 안에서 단지 방향으로
 * 보여 주는 방식으로 다시 연다(docs/backlog.md "지도" 로드뷰). 그때까지 단추·창 열기 코드는 남겨 둔다.
 */
export const ROADVIEW_ENABLED = false;

/**
 * 카카오맵 로드뷰 링크(사용자 결정 2026-11-26 A안: 새 창으로 열기). 키·비용 없이 카카오맵 웹의 공개 링크 형식을 쓴다.
 * 형식: https://map.kakao.com/link/roadview/{위도},{경도} — 그 자리에서 가장 가까운 로드뷰가 열린다.
 * 좌표가 없으면(지오코딩 전 단지) null.
 */
export function roadviewUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `https://map.kakao.com/link/roadview/${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/**
 * 로드뷰를 띄울 창의 크기·위치(사용자 요청 2026-11-26: 새 탭이 아니라 우리 사이트 위에 뜨는 창).
 * 지금 브라우저 창의 가운데에, 화면보다 크지 않게. 순수 함수라 테스트한다.
 */
export function popupFeatures(
  win: { screenX: number; screenY: number; outerWidth: number; outerHeight: number },
  size = { width: 960, height: 640 },
): string {
  const width = Math.min(size.width, Math.max(320, win.outerWidth - 40));
  const height = Math.min(size.height, Math.max(320, win.outerHeight - 80));
  const left = Math.round(win.screenX + (win.outerWidth - width) / 2);
  const top = Math.round(win.screenY + (win.outerHeight - height) / 2);
  return `popup,width=${width},height=${height},left=${left},top=${top}`;
}

/** 같은 이름의 창을 다시 쓴다: 다른 단지 로드뷰를 눌러도 창이 늘어나지 않고 그 창이 바뀐다 */
export const ROADVIEW_WINDOW = "hm-roadview";
