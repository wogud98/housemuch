import { describe, expect, it } from "vitest";

import { isLoginMessage } from "./loginPopup";

describe("로그인 결과 메시지", () => {
  it("우리 형식만 받는다", () => {
    expect(isLoginMessage({ type: "hm-login", result: "ok", id: "1" })).toBe(true);
    expect(isLoginMessage({ type: "other", result: "ok", id: "1" })).toBe(false);
    expect(isLoginMessage({ type: "hm-login", result: 1, id: "1" })).toBe(false);
    expect(isLoginMessage(null)).toBe(false);
    expect(isLoginMessage("hm-login")).toBe(false);
  });
});
