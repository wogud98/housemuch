/**
 * 카카오맵 로드뷰 링크(사용자 결정 2026-11-26 A안: 새 창으로 열기). 키·비용 없이 카카오맵 웹의 공개 링크 형식을 쓴다.
 * 형식: https://map.kakao.com/link/roadview/{위도},{경도} — 그 자리에서 가장 가까운 로드뷰가 열린다.
 * 좌표가 없으면(지오코딩 전 단지) null.
 */
export function roadviewUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `https://map.kakao.com/link/roadview/${lat.toFixed(6)},${lng.toFixed(6)}`;
}
