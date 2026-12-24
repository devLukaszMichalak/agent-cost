// The ECharts settings for the chart.

import type { BarSeriesOption, LineSeriesOption } from "echarts/charts";
import type { GridComponentOption, TooltipComponentOption } from "echarts/components";
import type { ComposeOption } from "echarts/core";

import { formatDay, hourName } from "../../lib/format.ts";
import { resolveColor } from "../../lib/providers.ts";
import { axisMaximum, hourOf } from "./chartData.ts";
import type { ChartType, UsageChart, Point } from "./chartData.ts";
import { tooltipHtml } from "./chartTooltip.ts";
import { formatAxis } from "./metrics.ts";

export type ChartOptions = ComposeOption<
  BarSeriesOption | LineSeriesOption | GridComponentOption | TooltipComponentOption
>;

/** Above this many hours, the axis names days instead of hours. */
const MOST_HOURS = 48;
const ANIMATION = 300; // milliseconds
const LABEL_SIZE = 11;

export function chartOptions(chart: UsageChart, type: ChartType): ChartOptions {
  const maximum = axisMaximum(chart, type);
  const grid = resolveColor("var(--color-grid)");
  const label = { color: resolveColor("var(--color-faint)"), fontSize: LABEL_SIZE };
  const byDay = namesDays(chart);
  return {
    animationDuration: ANIMATION,
    animationDurationUpdate: ANIMATION,
    textStyle: { fontFamily: getComputedStyle(document.body).fontFamily },
    grid: { left: 48, right: 8, top: 8, bottom: 24 },
    xAxis: {
      type: "category",
      data: chart.points.map((point) => point.key),
      axisLine: { lineStyle: { color: grid } },
      axisTick: { show: false },
      axisLabel: { ...label, ...timeLabels(chart) },
      splitLine: { show: byDay, interval: isMidnight, lineStyle: { color: grid } },
    },
    yAxis: {
      type: "value",
      min: 0,
      max: maximum,
      interval: maximum / 2,
      axisLabel: {
        ...label,
        formatter: (value: number) => formatAxis(value, chart.metric),
        margin: 8,
      },
      splitLine: { lineStyle: { color: grid, type: [2, 3] } },
    },
    tooltip: tooltip(chart, type),
    series: type === "line" ? lines(chart) : bars(chart),
  };
}

function namesDays(chart: UsageChart): boolean {
  return chart.unit === "hour" && chart.points.length > MOST_HOURS;
}

function isMidnight(_index: number, key: string): boolean {
  return hourOf(key) === 0;
}

function timeLabels(chart: UsageChart) {
  if (namesDays(chart)) {
    return {
      interval: isMidnight,
      align: "left" as const,
      formatter: (key: string) =>
        formatDay(key.slice(0, 10), { weekday: "short", day: "numeric" }).toUpperCase(),
    };
  }
  if (chart.unit === "hour") {
    return {
      interval: (_index: number, key: string) => hourOf(key) % 3 === 0,
      formatter: (key: string) => hourName(hourOf(key)),
    };
  }
  return { hideOverlap: true, formatter: (key: string) => formatDay(key).toUpperCase() };
}

function tooltip(chart: UsageChart, type: ChartType): TooltipComponentOption {
  return {
    trigger: "axis",
    confine: true,
    axisPointer:
      type === "line"
        ? { type: "line", lineStyle: { color: "#555" } }
        : { type: "shadow", shadowStyle: { color: "rgba(255,255,255,0.04)" } },
    backgroundColor: resolveColor("var(--color-raised)"),
    borderColor: resolveColor("var(--color-raised-line)"),
    borderWidth: 1,
    padding: [8, 10],
    textStyle: { color: resolveColor("var(--color-text)"), fontSize: 12.5 },
    extraCssText: "border-radius:8px;box-shadow:0 6px 18px #0008;min-width:150px;",
    formatter: (hovered) => {
      const first = Array.isArray(hovered) ? hovered[0] : hovered;
      const point = chart.points[first?.dataIndex ?? -1];
      return point ? tooltipHtml(chart, point) : "";
    },
  };
}

function lines({ series, points }: UsageChart): LineSeriesOption[] {
  return series.map(({ name, color }, index) => ({
    name,
    type: "line",
    color: resolveColor(color),
    // no value for hours still ahead, so the line stops at the current one
    data: points.map((point) => (point.future ? null : (point.values[index] ?? 0))),
    showSymbol: false,
    lineStyle: { width: 2 },
    ...(series.length === 1 && { areaStyle: { opacity: 0.12 } }),
    emphasis: { disabled: true },
  }));
}

function bars({ series, points }: UsageChart): BarSeriesOption[] {
  const background = resolveColor("var(--color-bg)");
  const gap = points.length <= 60 ? 1 : 0; // separates the segments of a bar
  return series.map(({ name, color }, index) => ({
    name,
    type: "bar",
    stack: "all",
    color: resolveColor(color),
    barMaxWidth: 22,
    barCategoryGap: "20%",
    data: points.map((point) => ({
      value: point.values[index] ?? 0,
      itemStyle: {
        borderRadius: isTopSegment(point, index) ? [3, 3, 0, 0] : 0,
        borderColor: background,
        borderWidth: gap,
      },
    })),
    emphasis: { disabled: true },
  }));
}

function isTopSegment(point: Point, index: number): boolean {
  return point.values.findLastIndex((value) => value > 0) === index;
}
