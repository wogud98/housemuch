// Tailwind CSS v4 공식 PostCSS 플러그인. Next.js(Turbopack)가 CSS를 처리할 때 이 설정을 읽는다.
// (예전 @tailwindcss/turbopack 로더는 globals.css를 고쳐도 개발 서버에 반영되지 않는 문제가 세 번 있어 바꿈, 2026-11-23)
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
