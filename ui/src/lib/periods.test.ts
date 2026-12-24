import { expect, test } from "vitest";

import { DEFAULT_PERIOD, periodById, PERIODS } from "./periods.ts";

test("finds every period by its id", () => {
  for (const period of PERIODS) expect(periodById(period.id)).toBe(period);
  expect(new Set(PERIODS.map((p) => p.id)).size).toBe(PERIODS.length);
});

test("falls back to the default for an unknown id", () => {
  expect(periodById("nonsense").id).toBe(DEFAULT_PERIOD);
});
