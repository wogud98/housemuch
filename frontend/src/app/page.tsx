import KoreaMap from "@/components/KoreaMap";

/**
 * 첫 화면. 미니멀 원칙에 따라 지도가 화면 전체를 차지한다. (spec 6절)
 * 검색창과 챗봇 버튼은 해당 기능을 만들 때 지도 위에 올린다.
 */
export default function Home() {
  return (
    <main className="relative h-dvh w-full">
      <KoreaMap />
      <h1 className="pointer-events-none absolute left-4 top-4 rounded-md bg-white/95 text-neutral-900 px-3 py-1.5 text-lg font-semibold shadow">
        하우스머치
      </h1>
    </main>
  );
}
