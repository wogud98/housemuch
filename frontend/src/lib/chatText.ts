/**
 * 상담 답변 글을 화면 조각으로 나눈다. LLM 글을 HTML로 넣지 않고(주입 방지) 굵게(**…**)와 출처 번호([1])만 알아본다.
 */
export type TextPart = { kind: "text"; text: string } | { kind: "bold"; text: string } | { kind: "cite"; ns: number[] };

export function parseAnswer(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const re = /\*\*([^*]+)\*\*|\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) parts.push({ kind: "text", text: text.slice(last, i) });
    if (m[1] !== undefined) parts.push({ kind: "bold", text: m[1] });
    else parts.push({ kind: "cite", ns: m[2].split(",").map((x) => Number(x.trim())) }); // [1] 또는 [1, 2]
    last = i + m[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}
