/** 로그인해야 쓰는 기능 버튼의 오른쪽 위 모서리에 붙는 작은 픽셀 자물쇠(형광 연두 몸체). 버튼 글자·title이 뜻을 전하므로 그림은 읽지 않게 숨긴다. */
export default function LockMark({ className = "" }: { className?: string }) {
  return (
    <svg width="11" height="13" viewBox="0 0 7 8" shapeRendering="crispEdges" aria-hidden="true" className={`flex-none ${className}`}>
      <path d="M2 0h3v1h1v2h1v5H0V3h1V1h1zM2 1v2h3V1z" fill="#1d1d1f" />
      <path d="M1 4h5v3H1z" fill="#c2ff2e" />
      <path d="M3 5h1v1H3z" fill="#1d1d1f" />
    </svg>
  );
}
