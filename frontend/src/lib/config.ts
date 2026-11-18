/**
 * 프론트엔드 공통 설정값.
 *
 * NEXT_PUBLIC_ 으로 시작하는 환경변수만 브라우저 코드에 들어간다(빌드할 때 값이 박힌다).
 * 그래서 여기에는 비밀값을 절대 두지 않는다.
 */

/** 로컬 개발에서 FastAPI 서버 주소. 배포 시 NEXT_PUBLIC_API_BASE_URL로 덮어쓴다. */
const DEFAULT_API_BASE_URL = "http://localhost:8000";

export function getApiBaseUrl(envValue: string | undefined = process.env.NEXT_PUBLIC_API_BASE_URL): string {
  // 끝의 슬래시를 지워서 `${base}/health`처럼 이어 붙일 때 '//'가 생기지 않게 한다.
  return (envValue?.trim() || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
}

/** 첫 화면에서 대한민국 전체가 보이도록 하는 지도 중심과 확대 단계. [경도, 위도] 순서다. */
export const KOREA_INITIAL_VIEW = {
  center: [127.8, 36.0] as [number, number],
  zoom: 6,
};

/** 사용자가 대한민국 밖으로 너무 멀리 끌고 가지 못하게 하는 범위. [[서남쪽], [동북쪽]] */
export const KOREA_MAX_BOUNDS: [[number, number], [number, number]] = [
  [122.0, 32.0],
  [134.0, 39.5],
];
