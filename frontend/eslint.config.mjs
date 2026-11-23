import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-verify/**", // scripts/verify.sh 빌드 폴더(개발 서버와 분리)
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 설치된 라이브러리에서 복사한 생성물(scripts/copy-maplibre-worker.mjs)
    "public/vendor/**",
  ]),
]);

export default eslintConfig;
