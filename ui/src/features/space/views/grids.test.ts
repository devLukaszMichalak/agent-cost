import { expect, test } from "vitest";

import { heatColor } from "../../../lib/heat.ts";
import { modelColor } from "../../../lib/providers.ts";
import { makeInsights, makeModelUse } from "../../../test/data.ts";
import { modelsGrid, timeColumns } from "./models.ts";
import { weekGrid } from "./week.ts";
import { firstWeek, yearGrid } from "./year.ts";

test("the year has a tower per day, Monday first", () => {
  const start = "2025-12-22"; // a Monday
  const grid = yearGrid({ start, end: "2026-12-24", days: { "2025-12-23": 7 } });
  expect(grid.towers).toHaveLength(52 * 7 + 4);
  expect(grid.towers[1]).toMatchObject({ x: 0, z: 1.5, cost: 7 });
  expect(grid.towers[1]?.hover).toEqual({
    title: "Tue, Dec 23, 2025",
    rows: [{ label: "Cost", value: "$7.00" }],
  });
  expect(grid.towers.at(-1)).toMatchObject({ x: 52, z: 3 * 1.5 });
  expect(grid.labels.filter((label) => label.height === 1.2).map((label) => label.text)).toEqual([
    "Mon",
    "Wed",
    "Fri",
  ]);
});

test("the year leaves out unused weeks but shows at least half a year", () => {
  const span = { start: "2025-12-22", end: "2026-12-24" };
  expect(firstWeek({ ...span, days: { "2026-03-04": 1 } }).getMonth()).toBe(2);
  const recent = firstWeek({ ...span, days: { "2026-12-20": 1 } });
  expect([recent.getMonth(), recent.getDate(), recent.getDay()]).toEqual([5, 22, 1]);
  expect(firstWeek({ ...span, days: { "2025-12-22": 1 } }).getDate()).toBe(22);
});

test("the week has a tower per hour with its share of the cost", () => {
  const { towers } = weekGrid(makeInsights({ total: 50 }));
  expect(towers).toHaveLength(7 * 24);
  expect(towers[2 * 24 + 9]).toMatchObject({
    z: 3,
    cost: 25,
    hover: {
      title: "Wednesday · 09:00–10:00",
      rows: [{ value: "$25.00" }, { value: "50.0%" }],
    },
  });
  expect(weekGrid({ hours: [[0]], total: 0 }).towers[0]?.hover.rows[1]?.value).toBe("0.0%");
});

test("short periods get a column per day, long ones per week", () => {
  const short = timeColumns(["2026-12-10", "2026-12-01"]);
  expect([short.count, short.weekly, short.indexOf("2026-12-03")]).toEqual([10, false, 2]);
  const long = timeColumns(["2026-10-01", "2026-12-01"]);
  expect([long.count, long.weekly, long.indexOf("2026-10-08")]).toEqual([9, true, 1]);
  expect(long.dayOf(1)).toBe("2026-10-08");
});

test("weeks do not shift when the clocks change", () => {
  const time = timeColumns(["2026-10-19", "2026-12-20"]);
  expect(time.indexOf("2026-10-26")).toBe(1);
  expect(time.dayOf(1)).toBe("2026-10-26");
});

test("the timeline puts the newest model in front, in its own color", () => {
  const old = makeModelUse({ model: "old", cost: 1, days: { "2026-10-01": 1 } });
  const recent = makeModelUse({
    model: "new",
    cost: 9,
    days: { "2026-12-01": 4, "2026-12-02": 5 },
  });
  const ranks = { claude: ["new", "old"] };
  const grid = modelsGrid({ models: [recent, old], ranks });

  expect(grid.legend?.map((entry) => entry.label)).toEqual(["old", "new"]);
  const used = grid.towers.filter((tower) => tower.cost > 0);
  expect(used.map((tower) => tower.cost)).toEqual([1, 9]); // both days fall in one week
  expect(used[1]?.color).toBe(modelColor(ranks, "new", "claude"));
  expect(used[1]?.hover.rows[0]).toEqual({ label: "Week from Nov 26", value: "$9.00" });
  expect(grid.towers.find((tower) => tower.cost === 0)?.color).toBe(heatColor(0));
});

test("the timeline shows at most twelve models", () => {
  const models = Array.from({ length: 15 }, (_, i) => makeModelUse({ model: `m${i}`, cost: i }));
  const grid = modelsGrid({ models, ranks: {} });
  expect(grid.legend).toHaveLength(12);
  expect(grid.legend?.some((entry) => entry.label === "m2")).toBe(false);
});
