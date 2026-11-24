import type { Provider } from "@/lib/loginPopup";

/** 로그인 버튼 앞 로고: Google은 네 색 G, 카카오는 검은 말풍선(각 회사 로그인 버튼 안내의 기본 모양) */
export default function ProviderLogo({ provider, size = 18 }: { provider: Provider; size?: number }) {
  if (provider === "google")
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="flex-none">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="flex-none">
      <path fill="#000" d="M12 3C6.48 3 2 6.53 2 10.88c0 2.8 1.87 5.27 4.68 6.66l-.95 3.5c-.08.3.26.55.52.38l4.13-2.74c.53.06 1.07.09 1.62.09 5.52 0 10-3.53 10-7.89C22 6.53 17.52 3 12 3z" />
    </svg>
  );
}
