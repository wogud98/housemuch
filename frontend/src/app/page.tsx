import KoreaMap from "@/components/KoreaMap";

/**
 * 첫 화면. 미니멀 원칙에 따라 지도가 화면 전체를 차지한다. (spec 6절)
 * 검색창과 챗봇 버튼은 해당 기능을 만들 때 지도 위에 올린다.
 */
export default function Home() {
  return (
    <main className="relative h-dvh w-full overflow-clip">
      <KoreaMap />
    </main>
  );
}
