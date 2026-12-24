import { describe, expect, it } from "vitest";

import type { Summary } from "../../api/types.ts";
import { dayKey } from "../../lib/format.ts";
import { makeSummary, used } from "../../test/data.ts";
import { axisMaximum, buildChart, hasUsage, pointTitle } from "./chartData.ts";
import type { UsageChart } from "./chartData.ts";

const NOW = new Date(2026, 11, 18, 14, 30);

function days(count: number): Summary["buckets"] {
  return Array.from({ length: count }, (_, n) => ({
    key: dayKey(new Date(2026, 0, 1 + n)),
    providers: { claude: used(1) },
    models: { opus: used(1) },
  }));
}

function chartOf(...values: number[][]): UsageChart {
  const points = values.map((v) => ({ key: "2026-12-17", future: false, values: v }));
  return { unit: "day", metric: "cost", series: [], points };
}

describe("series", () => {
  it("is one per provider without a filter", () => {
    const chart = buildChart(makeSummary(), "cost", null, null, NOW);
    expect(chart.series.map((s) => s.name)).toEqual(["Claude Code", "Codex"]);
    expect(chart.points.map((p) => p.values)).toEqual([
      [5, 0],
      [0, 0],
      [15, 10],
    ]);
  });

  it("is one per model of the chosen provider, ordered by rank and without free ones", () => {
    const model = (name: string, cost: number) =>
      ({
        model: name,
        provider: "claude",
        cost,
        tokens: 1,
        calls: 1,
        share: 0,
        priced: true,
      }) as const;
    const data = makeSummary({
      models: [model("unranked", 9), model("haiku", 5), model("opus", 3), model("free", 0)],
      ranks: { claude: ["opus", "haiku"] },
    });
    const { series } = buildChart(data, "cost", "claude", null, NOW);
    expect(series.map((s) => s.name)).toEqual(["opus", "haiku", "unranked"]);
  });

  it("is only the chosen model", () => {
    const data = makeSummary();
    const { series, points } = buildChart(data, "cost", null, data.models[1] ?? null, NOW);
    expect(series.map((s) => s.name)).toEqual(["gpt"]);
    expect(points.map((p) => p.values)).toEqual([[0], [0], [10]]);
  });
});

describe("metric", () => {
  it.each([
    ["cost", [5, 0]],
    ["tokens", [5000, 0]],
    ["calls", [10, 0]],
  ] as const)("can be %s", (metric, first) => {
    const { points } = buildChart(makeSummary(), metric, null, null, NOW);
    expect(points[0]?.values).toEqual(first);
  });

  it("shows models without a price as soon as it is not cost", () => {
    const secret = { cost: 0, tokens: 70, calls: 3 };
    const data = makeSummary({
      models: [{ ...secret, model: "secret", provider: "claude", share: 0, priced: false }],
      buckets: [{ key: "2026-12-16", providers: { claude: secret }, models: { secret } }],
    });
    expect(buildChart(data, "cost", "claude", null, NOW).series).toEqual([]);
    const { series, points } = buildChart(data, "tokens", "claude", null, NOW);
    expect(series.map((item) => item.name)).toEqual(["secret"]);
    expect(points[0]?.values).toEqual([70]);
  });
});

describe("points", () => {
  it("stay days up to 120 days", () => {
    expect(buildChart(makeSummary({ buckets: days(120) }), "cost", null, null, NOW).unit).toBe(
      "day",
    );
  });

  it("become weeks above that, and the last week may be shorter", () => {
    const { unit, points } = buildChart(
      makeSummary({ buckets: days(121) }),
      "cost",
      null,
      null,
      NOW,
    );
    expect(unit).toBe("week");
    expect(points).toHaveLength(18);
    expect(points[0]).toMatchObject({ key: "2026-01-01", end: "2026-01-07", values: [7, 0] });
    expect(points.at(-1)).toMatchObject({ key: "2026-04-30", end: "2026-05-01", values: [2, 0] });
  });

  it("know which hours are still ahead", () => {
    const buckets = ["13", "14", "15"].map((hour) => ({
      key: `2026-12-18T${hour}`,
      providers: {},
      models: {},
    }));
    const chart = buildChart(makeSummary({ bucket: "hour", buckets }), "cost", null, null, NOW);
    expect(chart.unit).toBe("hour");
    expect(chart.points.map((p) => p.future)).toEqual([false, false, true]);
    expect(hasUsage(chart)).toBe(false);
  });
});

it("names the time a point covers", () => {
  const point = { future: false, values: [] };
  expect(pointTitle({ ...point, key: "2026-12-17T23" }, "hour")).toBe("Thu, Dec 17 · 23:00–00:00");
  expect(pointTitle({ ...point, key: "2026-12-17" }, "day")).toBe("Thu, Dec 17, 2026");
  expect(pointTitle({ ...point, key: "2026-12-17", end: "2026-12-23" }, "week")).toBe(
    "Dec 17 – Dec 23",
  );
});

describe("axis maximum", () => {
  it("fits the stacked total for bars and the highest value for lines", () => {
    expect(axisMaximum(chartOf([30, 30], [10, 5]), "bar")).toBe(100);
    expect(axisMaximum(chartOf([30, 30], [10, 5]), "line")).toBe(50);
  });

  it.each([
    [0, 1],
    [0.3, 0.5],
    [20, 20],
    [210, 250],
    [700, 1000],
  ])("rounds %d up to %d", (value, expected) => {
    expect(axisMaximum(chartOf([value]), "bar")).toBeCloseTo(expected);
  });

  it.each([
    [1, 2],
    [3, 4],
    [5, 6],
    [21, 40],
    [700, 1000],
  ])("has a whole number of calls in the middle for %d", (value, expected) => {
    expect(axisMaximum({ ...chartOf([value]), metric: "calls" }, "bar")).toBe(expected);
  });
});
