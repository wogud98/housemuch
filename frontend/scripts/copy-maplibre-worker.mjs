// maplibre-gl의 worker 파일을 public/vendor/로 복사한다. (npm run dev·build 전에 자동 실행)
//
// 왜 필요한가: maplibre-gl v6는 지도를 그리는 무거운 작업을 별도 worker 파일로 돌린다.
// 기본으로는 자기 파일 위치(import.meta.url)를 기준으로 worker 주소를 계산하는데, Next.js가 파일을
// 묶으면서(번들링) 그 위치가 바뀌어 "Worker failed to load" 오류가 난다.
// 그래서 worker 파일을 고정된 주소(/vendor/...)에 두고 setWorkerUrl로 알려 준다(src/components/KoreaMap.tsx).
// 설치된 버전의 파일을 매번 복사하므로 라이브러리를 올려도 버전이 어긋나지 않는다.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs");
const dest = join(root, "public/vendor/maplibre-gl-worker.mjs");
mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log("maplibre worker →", dest.replace(root + "/", ""));
