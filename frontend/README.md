# 하우스머치 frontend

Next.js(정적 내보내기) + MapLibre GL JS. 구조와 결정 근거는 루트의 `docs/architecture.md`, `docs/adr/`를 본다.

```sh
npm ci            # 설치
npm run dev       # 개발 서버 http://localhost:3000
npm run lint      # ESLint
npm run typecheck # TypeScript 타입 검사
npm test          # Vitest 단위 테스트
npm run build     # 정적 파일 생성 → out/
```
