import { expect, test } from "vitest";

import * as format from "./format.ts";

test.each([
  [0, "$0.00"],
  [1234.5, "$1,234.50"],
])("usd(%d) is %s", (value, text) => {
  expect(format.usd(value)).toBe(text);
});

test.each([
  [0.254, "$0.25"],
  [2, "$2"],
  [12.34, "$12.3"],
  [1500, "$1.5k"],
  [12_400, "$12k"],
])("usdShort(%d) is %s", (value, text) => {
  expect(format.usdShort(value)).toBe(text);
});

test.each([
  [999, "999"],
  [1500, "1.5K"],
  [2_340_000, "2.3M"],
  [234_000_000, "234M"],
  [1_234_000_000, "1.23B"],
])("tokens(%d) is %s", (value, text) => {
  expect(format.tokens(value)).toBe(text);
});

test("names counts, shares and hours", () => {
  expect(format.percent(0.1234)).toBe("12.3%");
  expect(format.plural(1, "day")).toBe("1 day");
  expect(format.plural(1200, "day")).toBe("1,200 days");
  expect(format.hourName(9)).toBe("09:00");
  expect(format.hourName(24)).toBe("00:00");
});

test("day keys survive the way to a date and back", () => {
  for (const key of ["2026-01-01", "2026-03-29", "2026-12-31"]) {
    expect(format.dayKey(format.parseDay(key))).toBe(key);
  }
});

test("writes days and months", () => {
  expect(format.formatDay("2026-12-17")).toBe("Dec 17");
  expect(format.formatFullDay("2026-12-17")).toBe("Thu, Dec 17, 2026");
  expect(format.formatMonth("2026-12", { month: "long" })).toBe("December");
});
