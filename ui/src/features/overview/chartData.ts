// Works out what the chart draws. No drawing here.

import type { Amounts, ModelShare, ProviderId, Summary } from "../../api/types.ts";
import { dayKey, formatDay, formatFullDay, hourName } from "../../lib/format.ts";
import { modelColor, PROVIDER_COLORS } from "../../lib/providers.ts";
import { axisSteps } from "./metrics.ts";
import type { Metric } from "./metrics.ts";

export type Unit = "hour" | "day" | "week";
export type ChartType = "bar" | "line";

/** One color of the chart. */
export interface Series {
  name: string;
  color: string;
}

/** One bar, or one place on each line. */
export interface Point {
  /** The day or hour it starts, such as 2026-12-17 or 2026-12-17T14. */
  key: string;
  /** The last day of a week. */
  end?: string;
  /** Still ahead, such as the rest of today. */
  future: boolean;
  /** Amount per series. */
  values: number[];
}

export interface UsageChart {
  unit: Unit;
  metric: Metric;
  series: Series[];
  points: Point[];
}

interface ValueSeries extends Series {
  amounts: (bucket: Summary["buckets"][number]) => Amounts | undefined;
}

/** Above this many days, days are added up to weeks so that bars stay readable. */
const MOST_DAYS = 120;

/** One series per provider, or per model of the chosen provider, or only the chosen model. */
export function buildChart(
  data: Summary,
  metric: Metric,
  provider: ProviderId | null,
  model: ModelShare | null,
  now: Date,
): UsageChart {
  const series = chooseSeries(data, metric, provider, model);
  const hourly = data.bucket === "hour";
  const thisHour = `${dayKey(now)}T${String(now.getHours()).padStart(2, "0")}`;
  const points = data.buckets.map((bucket) => ({
    key: bucket.key,
    future: hourly && bucket.key > thisHour,
    values: series.map((s) => s.amounts(bucket)?.[metric] ?? 0),
  }));
  const weekly = !hourly && points.length > MOST_DAYS;
  return {
    metric,
    unit: hourly ? "hour" : weekly ? "week" : "day",
    series: series.map(({ name, color }) => ({ name, color })),
    points: weekly ? foldWeeks(points) : points,
  };
}

function chooseSeries(
  data: Summary,
  metric: Metric,
  provider: ProviderId | null,
  model: ModelShare | null,
): ValueSeries[] {
  if (model) return [modelSeries(data, model)];
  if (provider) {
    return data.models
      .filter((m) => m.provider === provider && m[metric] > 0)
      .toSorted((a, b) => rank(data, a) - rank(data, b))
      .map((m) => modelSeries(data, m));
  }
  return data.providers.map(({ id, name }) => ({
    name,
    color: PROVIDER_COLORS[id],
    amounts: (bucket) => bucket.providers[id],
  }));
}

function modelSeries(data: Summary, { model, provider }: ModelShare): ValueSeries {
  return {
    name: model,
    color: modelColor(data.ranks, model, provider),
    amounts: (bucket) => bucket.models[model],
  };
}

function rank(data: Summary, { model, provider }: ModelShare): number {
  const index = data.ranks[provider]?.indexOf(model) ?? -1;
  return index < 0 ? Number.POSITIVE_INFINITY : index;
}

function foldWeeks(days: Point[]): Point[] {
  const weeks: Point[] = [];
  for (const [index, day] of days.entries()) {
    const week = weeks.at(-1);
    if (index % 7 === 0 || !week) {
      weeks.push({ ...day, end: day.key });
    } else {
      week.end = day.key;
      week.values = week.values.map((value, i) => value + (day.values[i] ?? 0));
    }
  }
  return weeks;
}

export function pointTotal(point: Point): number {
  return point.values.reduce((sum, value) => sum + value, 0);
}

export function hasUsage(chart: UsageChart): boolean {
  return chart.points.some((point) => pointTotal(point) > 0);
}

/** The time a point covers, as text. */
export function pointTitle(point: Point, unit: Unit): string {
  if (unit === "week") return `${formatDay(point.key)} – ${formatDay(point.end ?? point.key)}`;
  if (unit === "day") return formatFullDay(point.key);
  const day = formatDay(point.key.slice(0, 10), {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const hour = hourOf(point.key);
  return `${day} · ${hourName(hour)}–${hourName(hour + 1)}`;
}

/** 14 for 2026-12-17T14 */
export function hourOf(key: string): number {
  return Number(key.slice(11, 13));
}

/** The end of the vertical axis: a round number that fits the highest bar or line. */
export function axisMaximum(chart: UsageChart, type: ChartType): number {
  // Bars are stacked, so their total has to fit. Lines are drawn separately.
  const highest = Math.max(
    ...chart.points.map((point) =>
      type === "bar" ? pointTotal(point) : Math.max(...point.values),
    ),
  );
  if (highest <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(highest));
  const step = axisSteps(chart.metric).find((s) => s >= highest / power) ?? 10;
  return step * power;
}
