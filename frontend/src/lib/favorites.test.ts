import { describe, expect, it } from "vitest";

import type { FavoriteItem } from "./api";
import { findFavorite, hasFavoriteNews } from "./favorites";

const base = {
  name: "",
  place: "",
  housing_type: null,
  level: null,
  last_deal_date: null,
  last_price_krw: null,
  created_at: "",
  new_trades: 0,
  new_highs: 0,
};
const items: FavoriteItem[] = [
  { ...base, id: 1, complex_id: 10, region_code: null },
  { ...base, id: 2, complex_id: null, region_code: "1165010600" },
];

describe("즐겨찾기 찾기", () => {
  it("단지·지역을 각자 기준으로 찾는다", () => {
    expect(findFavorite(items, { complex_id: 10 })?.id).toBe(1);
    expect(findFavorite(items, { region_code: "1165010600" })?.id).toBe(2);
    expect(findFavorite(items, { complex_id: 11 })).toBeUndefined();
  });

  it("새 거래가 있는 즐겨찾기가 하나라도 있으면 계정 메뉴에 표시", () => {
    expect(hasFavoriteNews(items)).toBe(false);
    expect(hasFavoriteNews(undefined)).toBe(false);
    expect(hasFavoriteNews([items[0], { ...items[1], new_trades: 2, new_highs: 1 }])).toBe(true);
  });
});
