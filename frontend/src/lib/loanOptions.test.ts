import { describe, expect, it } from "vitest";

import type { LoanEstimate, LoanOptions, PolicyOption } from "./api";
import { EMPTY_ANSWERS } from "./consultSurvey";
import { affordabilityOf, bestAreaCap, bestOf, houseTypeOf, mapLimits, optionsRequest } from "./loanOptions";

const policy = (key: string, max: number | null, status: PolicyOption["status"] = "ok", area: number | null = 85): PolicyOption => ({
  key,
  name: key === "newborn" ? "신생아 특례 디딤돌" : key,
  family: "didimdol",
  status,
  reasons: [],
  max_price: max,
  loan: null,
  binding: null,
  ltv_rate: null,
  limit: null,
  rate: null,
  years: null,
  monthly_payment: null,
  notes: [],
  sources: [],
  max_area_m2: area,
});
const bank = { max_price: 333_330_000 } as LoanEstimate;
const options = (best: string | null): LoanOptions => ({
  bank,
  bank_note: null,
  policy: [policy("newborn", 483_330_000), policy("didimdol", 600_000_000, "check")],
  best,
  as_of: "2026-11-27",
  rules_version: "2026-11-27",
});

describe("정책대출 비교 결과", () => {
  it("주택 유형 이름을 계산 쪽 이름으로", () => {
    expect(houseTypeOf("row_house")).toBe("rowhouse");
    expect(houseTypeOf("apartment")).toBe("apartment");
  });

  it("가장 유리한 것은 서버가 고른 best(확인 필요는 아무리 커도 아님)", () => {
    expect(bestOf(options("newborn"))).toEqual({ key: "newborn", name: "신생아 특례 디딤돌", maxPrice: 483_330_000 });
    expect(bestOf(options("bank"))?.maxPrice).toBe(333_330_000);
    expect(bestOf(options(null))).toBeNull();
    expect(bestAreaCap(options("newborn"))).toBe(85);
    expect(bestAreaCap(options("bank"))).toBeNull();
  });

  it("입력창 값 → 요청(만원 → 원, 주택 유형 포함)", () => {
    const a = { ...EMPTY_ANSWERS, home: "no_home" as const, head: "yes" as const, savings: "20000", income: "10000" };
    const req = optionsRequest(a, { region_code: "1117010100" }, "row_house");
    expect(req.savings).toBe(200_000_000);
    expect(req.situation.household_head).toBe(true);
    expect(req.situation.house_type).toBe("rowhouse");
  });
});

describe("지도 색칠 한도", () => {
  it("면적 제한 없는 한도(은행·보금자리론 중 큰 것)와 85㎡ 이하 한도(디딤돌)를 나눈다", () => {
    const o: LoanOptions = {
      ...options("newborn"),
      policy: [policy("newborn", 483_330_000), policy("bogeumjari", 400_000_000, "ok", null), policy("didimdol", 900_000_000, "check")],
    };
    // 확인 필요(9억)는 빼고, 보금자리론 4억 > 은행 3.3억
    expect(mapLimits(o)).toEqual({ open: 400_000_000, capped: { maxPrice: 483_330_000, areaM2: 85 } });
  });
  it("85㎡ 상품이 면적 제한 없는 것보다 작으면 따로 두지 않는다", () => {
    const o: LoanOptions = { ...options("bank"), bank: { max_price: 600_000_000 } as LoanEstimate };
    expect(mapLimits(o).capped).toBeNull();
  });
  it("구분별로 모으고, 상한 상품이 없는 구분은 면적 제한 없는 값을 그대로", () => {
    const withCap = options("newborn");
    const noCap: LoanOptions = { ...options("bank"), policy: [] };
    const a = affordabilityOf({ regulated: noCap, capital: withCap, local: withCap }, 59);
    expect(a.minAreaM2).toBe(59);
    expect(a.maxByClass).toEqual({ regulated: 333_330_000, capital: 333_330_000, local: 333_330_000 });
    expect(a.capped).toEqual({ areaM2: 85, maxByClass: { regulated: 333_330_000, capital: 483_330_000, local: 483_330_000 } });
    expect(affordabilityOf({ regulated: noCap, capital: noCap, local: noCap }, null).capped).toBeNull();
  });
});
