import { readFile } from "node:fs/promises";
import path from "node:path";

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "개인정보 처리방침 · 하우스머치" };

/**
 * 개인정보 처리방침. 원본은 docs/privacy-policy.md 한 곳이고, 빌드할 때 읽어 정적 페이지로 만든다(내용을 두 군데 두지 않음).
 * Markdown은 제목·표·목록 정도만 쓰므로 줄 단위로 단순하게 보여 준다.
 */
export default async function PrivacyPage() {
  const md = await readFile(path.join(process.cwd(), "..", "docs", "privacy-policy.md"), "utf-8");
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-[15px] leading-relaxed text-[#1d1d1f]">
      <Link href="/" className="text-[14px] text-[#0066cc] hover:underline">
        ← 지도로 돌아가기
      </Link>
      <article className="mt-6 flex flex-col gap-1.5">
        {md.split("\n").map((line, i) => {
          const clean = line.replace(/\*\*/g, "");
          if (line.startsWith("# ")) return <h1 key={i} className="mb-2 text-[26px] font-bold">{clean.slice(2)}</h1>;
          if (line.startsWith("## ")) return <h2 key={i} className="mt-5 text-[18px] font-semibold">{clean.slice(3)}</h2>;
          if (/^\|[-| ]+\|$/.test(line.trim())) return null;
          if (line.startsWith("|"))
            return (
              <p key={i} className="grid grid-cols-[repeat(auto-fit,minmax(0,1fr))] gap-2 border-b border-black/10 py-1 text-[13px]">
                {clean.split("|").slice(1, -1).map((c, j) => (
                  <span key={j}>{c.trim()}</span>
                ))}
              </p>
            );
          if (line.startsWith("- ")) return <p key={i} className="pl-4 -indent-3">• {clean.slice(2)}</p>;
          return line.trim() ? <p key={i}>{clean}</p> : null;
        })}
      </article>
    </main>
  );
}
