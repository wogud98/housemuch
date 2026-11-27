import { afterEach, describe, expect, it, vi } from "vitest";

import { currentNotice, showNotice } from "./notice";

describe("위쪽 알림", () => {
  afterEach(() => vi.useRealTimers());

  it("새 알림은 앞 알림을 바꾸고, 마지막 알림부터 4초 뒤 사라진다", () => {
    vi.useFakeTimers();
    showNotice("하나");
    expect(currentNotice()).toBe("하나");
    vi.advanceTimersByTime(3000);
    showNotice("둘");
    expect(currentNotice()).toBe("둘");
    vi.advanceTimersByTime(3000); // 첫 알림의 4초는 지났지만 둘째 알림은 아직
    expect(currentNotice()).toBe("둘");
    vi.advanceTimersByTime(1000);
    expect(currentNotice()).toBeNull();
  });
});
