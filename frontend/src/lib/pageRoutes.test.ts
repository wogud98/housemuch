import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * CloudFront 화면 주소 함수(infra/terraform/web.tf의 PAGES)가 실제 화면(src/app의 page.tsx)과 같은지.
 * 화면을 새로 만들고 목록에 안 넣으면 운영에서 그 주소가 404 화면으로 가므로 여기서 잡는다(2026-11-26).
 */
const APP = path.join(__dirname, "..", "app");
const WEB_TF = path.join(__dirname, "..", "..", "..", "infra", "terraform", "web.tf");

function pageRoutes(dir: string, base = ""): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return pageRoutes(full, `${base}/${name}`);
    return name === "page.tsx" ? [base || "/"] : [];
  });
}

describe("CloudFront 화면 주소 목록", () => {
  it("web.tf의 PAGES가 src/app의 화면과 같다(첫 화면 / 제외)", () => {
    const tf = readFileSync(WEB_TF, "utf-8");
    const m = tf.match(/var PAGES = (\[[^\]]*\]);/);
    expect(m).not.toBeNull();
    const listed = JSON.parse((m as RegExpMatchArray)[1]) as string[];
    const actual = pageRoutes(APP).filter((r) => r !== "/");
    expect([...listed].sort()).toEqual(actual.sort());
  });
});
