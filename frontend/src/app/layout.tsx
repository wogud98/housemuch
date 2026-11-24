import type { Metadata } from "next";

// Pretendard 가변 글꼴, 동적 부분 집합: 글자 범위별로 92조각(합계 3MB)으로 나뉘어 있고,
// 브라우저는 화면에 실제로 나온 글자가 든 조각만 받는다(보통 첫 화면 수십~100KB대). 자체 호스팅·font-display: swap
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "HOWs MUCH · 하우스머치",
  description: "우리 동네 집값을 지도에서 한눈에",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
