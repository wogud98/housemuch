import { describe, expect, it } from "vitest";
import { buildValues, formatWon, initialForm, manwonToWon } from "./loanForm";

describe("상담 입력 칸", () => {
  it("만 원 단위 글을 원으로", () => {
    expect(manwonToWon("15,000")).toBe(150_000_000);
    expect(manwonToWon(" 7000 ")).toBe(70_000_000);
    expect(manwonToWon("1.5")).toBe(15_000);
    expect(manwonToWon("")).toBeNull();
    expect(manwonToWon("1억")).toBeNull();
  });

  it("금액 표기는 서버와 같다", () => {
    expect(formatWon(468_590_000)).toBe("4억 6,859만원");
    expect(formatWon(300_000_000)).toBe("3억원");
    expect(formatWon(70_000_000)).toBe("7,000만원");
  });

  it("받은 값으로 처음 칸을 채운다", () => {
    expect(
      initialForm([
        { key: "region_name", label: "지역", display: "구리시", value: "구리시" },
        { key: "savings", label: "모은 돈", display: "1억 5,000만원", value: 150_000_000 },
        { key: "first_home", label: "생애최초", display: "아니요", value: false },
      ]),
    ).toEqual({ region_name: "구리시", savings: "15000", annual_income: "", first_home: false });
  });

  it("보여 준 칸이 다 차야 보내고, 대화창 글을 만든다", () => {
    const form = { region_name: "구리시", savings: "15000", annual_income: "", first_home: true };
    expect(buildValues(form, ["savings", "annual_income"])).toBeNull();
    expect(buildValues({ ...form, annual_income: "7000" }, ["savings", "annual_income", "first_home"])).toEqual({
      values: { savings: 150_000_000, annual_income: 70_000_000, first_home: true },
      text: "모은 돈 1억 5,000만원, 연소득 7,000만원, 생애최초 네(으)로 계산해 줘",
    });
  });
});
