import type { Insights, ModelUse, Ranks } from "../../../api/types.ts";
import { dayKey, formatDay, parseDay } from "../../../lib/format.ts";
// What each model cost over time: a row per model, a column per day or week.
import { heatColor } from "../../../lib/heat.ts";
import { modelColor } from "../../../lib/providers.ts";
import { amount } from "../metrics.ts";
import type { Metric } from "../metrics.ts";
import { planTowers } from "../towers.ts";
import type { GroundLabel, Tower, TowerGrid } from "../towers.ts";
import type { Plan } from "../world.ts";

const MOST_MODELS = 12; // more rows would hide each other
const MOST_DAYS = 45; // longer periods get a column per week
const ROW = 1.7;
const DAY = 24 * 60 * 60 * 1000;

export function planModels(data: Insights, metric: Metric = "cost"): Plan {
  return planTowers(modelsGrid(data, metric), metric);
}

export function modelsGrid(
  { models, ranks }: Pick<Insights, "models" | "ranks">,
  metric: Metric = "cost",
): TowerGrid {
  const rows = models
    .toSorted((a, b) => b.cost - a.cost)
    .slice(0, MOST_MODELS)
    .toSorted((a, b) => firstDay(a).localeCompare(firstDay(b)));
  const time = timeColumns(rows.flatMap((model) => Object.keys(model.days)));
  const column = Math.min(3, Math.max(1, 30 / time.count));
  // Text grows with the grid, as the camera then stands further away.
  const height = Math.max(0.8, Math.max(time.count * column, rows.length * ROW * 1.6) / 42);

  const labels: GroundLabel[] = rows.map(({ model }, row) => ({
    text: model,
    x: -column,
    z: row * ROW,
    height,
    anchor: 1,
  }));
  const step = Math.ceil(time.count / 7); // about seven dates along the front
  for (let index = 0; index < time.count; index += step) {
    const text = formatDay(time.dayOf(index));
    labels.push({ text, x: index * column, z: rows.length * ROW + 0.4, height });
  }
  const longest = Math.max(0, ...rows.map(({ model }) => model.length));
  return {
    towers: rows.flatMap((model, row) => modelTowers(model, row, metric, { time, column, ranks })),
    labels,
    width: (time.count - 1) * column,
    depth: (rows.length - 1) * ROW,
    footprint: { x: column - 0.14, z: 0.9 },
    top: 9,
    left: column + longest * height * 0.42,
    from: [-0.3, 0.75, 1],
    legend: rows.map(({ model, provider }) => ({
      label: model,
      color: modelColor(ranks, model, provider),
    })),
  };
}

interface Columns {
  count: number;
  weekly: boolean;
  /** The column a day belongs to. */
  indexOf: (day: string) => number;
  /** The first day of a column. */
  dayOf: (index: number) => string;
}

/** Splits the time between the first and the last day into days, or weeks if it is long. */
export function timeColumns(days: readonly string[]): Columns {
  const used = days.toSorted();
  const start = parseDay(used[0] ?? dayKey(new Date()));
  const daysSince = (day: string) => Math.round((parseDay(day).getTime() - start.getTime()) / DAY);
  const span = daysSince(used.at(-1) ?? dayKey(start)) + 1;
  const weekly = span > MOST_DAYS;
  const length = weekly ? 7 : 1;
  return {
    count: Math.ceil(span / length),
    weekly,
    indexOf: (day) => Math.floor(daysSince(day) / length),
    dayOf: (index) => {
      const day = new Date(start);
      day.setDate(day.getDate() + index * length);
      return dayKey(day);
    },
  };
}

function modelTowers(
  { model, provider, cost: total, days }: ModelUse,
  row: number,
  metric: Metric,
  { time, column, ranks }: { time: Columns; column: number; ranks: Ranks },
): Tower[] {
  const costs = Array.from({ length: time.count }, () => 0);
  for (const [day, cost] of Object.entries(days)) {
    const index = time.indexOf(day);
    costs[index] = (costs[index] ?? 0) + cost;
  }
  const color = modelColor(ranks, model, provider);
  return costs.map((cost, index) => {
    const day = formatDay(time.dayOf(index));
    return {
      x: index * column,
      z: row * ROW,
      cost,
      color: cost > 0 ? color : heatColor(0),
      hover: {
        title: model,
        rows: [
          { label: time.weekly ? `Week from ${day}` : day, value: amount(metric, cost) },
          { label: "Whole period", value: amount(metric, total) },
        ],
      },
    };
  });
}

function firstDay({ days }: ModelUse): string {
  return Object.keys(days).toSorted()[0] ?? "";
}
