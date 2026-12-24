import type { Insights } from "../../../api/types.ts";
import { WEEKDAYS, hourName, percent } from "../../../lib/format.ts";
// The work week: a row per weekday, a column per hour.
import { amount, unit } from "../metrics.ts";
import type { Metric } from "../metrics.ts";
import { planTowers } from "../towers.ts";
import type { GroundLabel, Tower, TowerGrid } from "../towers.ts";
import type { Plan } from "../world.ts";

const COLUMN = 1.15;
const ROW = 1.5;

export function planWeek(data: Insights, metric: Metric = "cost"): Plan {
  return planTowers(weekGrid(data, metric), metric);
}

export function weekGrid(
  { hours, total }: Pick<Insights, "hours" | "total">,
  metric: Metric = "cost",
): TowerGrid {
  const towers: Tower[] = [];
  const labels: GroundLabel[] = [];
  for (const [row, weekday] of WEEKDAYS.entries()) {
    labels.push({ text: weekday.slice(0, 3), x: -1.9, z: row * ROW, height: 0.9 });
    for (const [hour, cost] of (hours[row] ?? []).entries()) {
      const hover = {
        title: `${weekday} · ${hourName(hour)}–${hourName(hour + 1)}`,
        rows: [
          { label: unit(metric), value: amount(metric, cost) },
          { label: "Share of total", value: percent(total > 0 ? cost / total : 0) },
        ],
      };
      towers.push({ x: hour * COLUMN, z: row * ROW, cost, hover });
    }
  }
  for (let hour = 0; hour < 24; hour += 3) {
    labels.push({ text: hourName(hour), x: hour * COLUMN, z: 7 * ROW, height: 0.85 });
  }
  return {
    towers,
    labels,
    width: 23 * COLUMN,
    depth: 6 * ROW,
    footprint: { x: COLUMN - 0.14, z: ROW - 0.14 },
    top: 8,
    from: [-0.45, 0.7, 1],
  };
}
