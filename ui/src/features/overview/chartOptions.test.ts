import { expect, it } from "vitest";

import type { UsageChart, Point } from "./chartData.ts";
import { chartOptions } from "./chartOptions.ts";
import { tooltipHtml } from "./chartTooltip.ts";

const SERIES = [
  { name: "one", color: "#111111" },
  { name: "<two>", color: "#222222" },
];

function chartOf(points: Partial<Point>[], unit: UsageChart["unit"] = "day"): UsageChart {
  const defaults = { key: "2026-12-17", future: false, values: [1, 2] };
  return {
    unit,
    metric: "cost",
    series: SERIES,
    points: points.map((p) => ({ ...defaults, ...p })),
  };
}

it("rounds only the top segment of each bar", () => {
  const { series } = chartOptions(chartOf([{ values: [1, 2] }, { values: [3, 0] }]), "bar");
  const round = [3, 3, 0, 0];
  expect(series).toMatchObject([
    {
      type: "bar",
      data: [{ itemStyle: { borderRadius: 0 } }, { itemStyle: { borderRadius: round } }],
    },
    {
      type: "bar",
      data: [{ itemStyle: { borderRadius: round } }, { itemStyle: { borderRadius: 0 } }],
    },
  ]);
});

it("ends lines at the current hour", () => {
  const { series } = chartOptions(
    chartOf([{ key: "2026-12-17T10" }, { key: "2026-12-17T11", future: true }], "hour"),
    "line",
  );
  expect(series).toMatchObject([{ data: [1, null] }, { data: [2, null] }]);
});

it("names days instead of hours on an axis of several days", () => {
  const hours = (count: number) =>
    chartOf(
      Array.from({ length: count }, () => ({ key: "2026-12-17T00" })),
      "hour",
    );
  expect(chartOptions(hours(48), "bar")).toMatchObject({ xAxis: { splitLine: { show: false } } });
  expect(chartOptions(hours(49), "bar")).toMatchObject({ xAxis: { splitLine: { show: true } } });
});

it("escapes names and adds a total in the tooltip", () => {
  const [point] = chartOf([{}]).points;
  const html = point ? tooltipHtml(chartOf([{}]), point) : "";
  expect(html).toContain("&lt;two&gt;");
  expect(html).not.toContain("<two>");
  expect(html).toContain("$3.00");
});

it("says that an hour still ahead has no value yet", () => {
  const [point] = chartOf([{ key: "2026-12-17T20", future: true }]).points;
  const html = point ? tooltipHtml(chartOf([{}], "hour"), point) : "";
  expect(html).toContain("Not yet");
  expect(html).not.toContain("$");
});

it("writes tokens and calls without a dollar sign", () => {
  const [point] = chartOf([{ values: [1_200_000, 300] }]).points;
  const chart = chartOf([{}]);
  if (!point) throw new Error("no point");
  expect(tooltipHtml({ ...chart, metric: "tokens" }, point)).toContain("1.2M");
  expect(tooltipHtml({ ...chart, metric: "calls" }, point)).toContain("1,200,300");
  expect(tooltipHtml({ ...chart, metric: "calls" }, point)).not.toContain("$");
});
