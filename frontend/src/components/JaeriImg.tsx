"use client";

import type { JaeriPose } from "@/lib/assistant";
import { jaeriSprite } from "@/lib/jaeriLook";
import { useEquippedHat } from "@/lib/wardrobe";

/** 상담 창 등의 작은 재리 그림: 쓴 모자를 따라간다(모자별 그림이 없는 자세는 지금 그림, lib/jaeriLook) */
export default function JaeriImg({ pose, alt, className }: { pose: JaeriPose; alt: string; className?: string }) {
  const hat = useEquippedHat();
  // eslint-disable-next-line @next/next/no-img-element -- 정적 내보내기라 이미지 최적화 서버가 없다
  return <img src={jaeriSprite(hat, pose).src} alt={alt} className={className} />;
}
