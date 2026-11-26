import type { Metadata } from "next";
import { Micro_5 } from "next/font/google";

// Pretendard 가변 글꼴, 동적 부분 집합: 글자 범위별로 92조각(합계 3MB)으로 나뉘어 있고,
// 브라우저는 화면에 실제로 나온 글자가 든 조각만 받는다(보통 첫 화면 수십~100KB대). 자체 호스팅·font-display: swap
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

// 로고(HOWs MUCH)용 픽셀 글꼴 Micro 5(OFL). next/font가 빌드 때 받아 함께 올리므로 외부 요청이 없다.
// 로고 글자만 쓰므로 라틴 부분 집합만(수 KB)
const logoFont = Micro_5({ weight: "400", subsets: ["latin"], display: "swap", variable: "--font-logo" });

export const metadata: Metadata = {
  title: "HOWs MUCH · 하우스머치",
  description: "우리 동네 집값을 지도에서 한눈에",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: 아래 스크립트가 그리기 전에 <html>에 표시를 붙인다(이 탭에서 로딩 화면을 이미 봤으면 다시 안 띄움)
    <html lang="ko" className={`h-full antialiased ${logoFont.variable}`} suppressHydrationWarning>
      <head>
        <script
          // 스크립트 번들보다 먼저 실행돼야 큰 로딩 화면이 번쩍이지 않는다. 내용은 고정된 글(사용자 입력 없음)
          dangerouslySetInnerHTML={{
            __html: `try{if(sessionStorage.getItem("hm.seenSplash")==="1")document.documentElement.dataset.hmSeen="1"}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
