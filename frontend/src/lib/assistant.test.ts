import { describe, expect, it } from "vitest";

import { assistantPose, formatHm, jaeriScale, nextQuotaReset, poseForReply, poseForStage, SLEEP_AFTER_MS } from "./assistant";

describe("재리 그림 고르기", () => {
  it("상담 단계마다 지금 하는 일", () => {
    expect(poseForStage(null)).toBe("think");
    expect(poseForStage("classify")).toBe("think");
    expect(poseForStage("calc")).toBe("desk");
    expect(poseForStage("retrieve")).toBe("read");
    expect(poseForStage("write")).toBe("desk");
  });

  it("답변 종류", () => {
    expect(poseForReply("answer")).toBe("paper");
    expect(poseForReply("ask")).toBe("sit");
    expect(poseForReply("refuse")).toBe("think");
    expect(poseForReply("error")).toBe("think");
  });

  it("로그인 전엔 늘 잠, 오래 안 건드리면 잠, 질문을 다 썼으면 잠", () => {
    const base = { loggedIn: true, remaining: 3, idleMs: 0 };
    expect(assistantPose({ ...base, loggedIn: false })).toBe("sleep");
    expect(assistantPose(base)).toBe("sit");
    expect(assistantPose({ ...base, idleMs: SLEEP_AFTER_MS })).toBe("sleep");
    expect(assistantPose({ ...base, loggedIn: false, idleMs: SLEEP_AFTER_MS })).toBe("sleep");
    expect(assistantPose({ ...base, remaining: 0 })).toBe("sleep");
    expect(assistantPose({ ...base, idleMs: SLEEP_AFTER_MS - 1 })).toBe("sit");
  });
});

describe("질문 수 다시 채워지는 때", () => {
  it("한국 시간 3시간 구간의 다음 시작", () => {
    // 2026-11-25 14:37 KST = 05:37 UTC → 15:00 KST = 06:00 UTC
    expect(nextQuotaReset(new Date("2026-11-25T05:37:00Z")).toISOString()).toBe("2026-11-25T06:00:00.000Z");
    // 23:10 KST → 다음 날 00:00 KST(= 15:00 UTC)
    expect(nextQuotaReset(new Date("2026-11-25T14:10:00Z")).toISOString()).toBe("2026-11-25T15:00:00.000Z");
    expect(formatHm(new Date("2026-11-25T06:00:00Z"))).toBe("15:00");
  });
});

describe("재리 크기 배율", () => {
  it("1440×900이 1배, 좁은 쪽 기준, 0.85~1.35", () => {
    expect(jaeriScale(1440, 900)).toBe(1);
    expect(jaeriScale(1920, 1080)).toBe(1.2); // 세로가 더 좁음
    expect(jaeriScale(3840, 2160)).toBe(1.35);
    expect(jaeriScale(1024, 640)).toBe(0.85);
  });
});
