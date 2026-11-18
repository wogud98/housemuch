import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "하우스머치",
  description: "우리 동네 집값을 지도에서 한눈에",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
