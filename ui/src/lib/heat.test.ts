import { expect, test } from "vitest";

import { heatLegend, heatLevel, heatLimits } from "./heat.ts";

test("limits are round and rise, even when all values are equal", () => {
  expect(heatLimits([5, 5, 5, 5])).toEqual([5, 6, 8]);
});

test("one huge value does not hide the differences between the others", () => {
  const costs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10_000];
  const limits = heatLimits(costs);
  const levels = new Set(costs.map((cost) => heatLevel(cost, limits)));
  expect([...levels]).toEqual([1, 2, 3, 4]);
});

test("ignores days without usage", () => {
  expect(heatLimits([0, 0, 0, 5, 5])).toEqual(heatLimits([5, 5]));
  expect(heatLimits([0, 0])).toEqual(heatLimits([]));
});

test("a value on a limit belongs to the level above it", () => {
  const limits = [1, 2, 5] as const;
  expect([0, 0.5, 1, 2, 5, 99].map((v) => heatLevel(v, limits))).toEqual([0, 1, 2, 3, 4, 4]);
});

test("the legend names every level", () => {
  expect(heatLegend([1, 2, 5]).map((entry) => entry.label)).toEqual([
    "None",
    "Under $1",
    "$1 to $2",
    "$2 to $5",
    "$5 and up",
  ]);
});
