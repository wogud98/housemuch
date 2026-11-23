import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 정적 내보내기: `npm run build` 결과(out/)를 S3 + CloudFront에 그대로 올린다. (ADR-0001)
  // 서버가 필요한 Next.js 기능(서버 액션, 요청 시 렌더링 등)은 쓸 수 없다. 데이터는 브라우저가 FastAPI에서 받는다.
  output: "export",
  // 검증 스크립트의 빌드는 다른 폴더를 써서, 돌고 있는 개발 서버(.next)의 캐시를 건드리지 않게 한다
  // (같은 폴더를 쓰면 개발 서버가 낡은 CSS를 내보내 유리 효과가 통째로 빠진 적이 있다)
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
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
