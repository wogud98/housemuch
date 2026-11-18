import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 정적 내보내기: `npm run build` 결과(out/)를 S3 + CloudFront에 그대로 올린다. (ADR-0001)
  // 서버가 필요한 Next.js 기능(서버 액션, 요청 시 렌더링 등)은 쓸 수 없다. 데이터는 브라우저가 FastAPI에서 받는다.
  output: "export",
  // cacheComponents·partialPrefetching(PPR)은 서버가 필요해 정적 내보내기와 함께 쓸 수 없어 뺐다.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
