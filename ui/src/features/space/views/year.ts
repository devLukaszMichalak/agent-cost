import type { Calendar, Insights } from "../../../api/types.ts";
import { WEEKDAYS, dayKey, formatDay, formatFullDay, parseDay } from "../../../lib/format.ts";
// The past year as a skyline: a row per weekday, a column per week.
import { amount, unit } from "../metrics.ts";
import type { Metric } from "../metrics.ts";
import { planTowers } from "../towers.ts";
import type { GroundLabel, Tower, TowerGrid } from "../towers.ts";
import type { Plan } from "../world.ts";

const ROW = 1.5;
const LEAST_WEEKS = 26;
const DAY = 24 * 60 * 60 * 1000;

export function planYear(data: Insights, metric: Metric = "cost"): Plan {
  return planTowers(yearGrid(data.calendar, metric), metric);
}

export function yearGrid(calendar: Calendar, metric: Metric = "cost"): TowerGrid {
  const towers: Tower[] = [];
  const labels: GroundLabel[] = [];
  const day = firstWeek(calendar);
  let month = day.getMonth();
  let week = 0;
  for (let index = 0; dayKey(day) <= calendar.end; index++) {
    const key = dayKey(day);
    const cost = calendar.days[key] ?? 0;
    week = Math.floor(index / 7);
    if (index % 7 === 0 && day.getMonth() !== month) {
      month = day.getMonth();
      const text = formatDay(key, { month: "short" });
      labels.push({ text, x: week + 0.5, z: 7 * ROW + 0.6, height: 1.3 });
    }
    const hover = {
      title: formatFullDay(key),
      rows: [{ label: unit(metric), value: amount(metric, cost) }],
    };
    towers.push({ x: week, z: (index % 7) * ROW, cost, hover });
    day.setDate(day.getDate() + 1);
  }
  for (const [row, name] of WEEKDAYS.entries()) {
    if (row % 2 === 0 && row < 5) {
      labels.push({ text: name.slice(0, 3), x: -2.2, z: row * ROW, height: 1.2 });
    }
  }
  return {
    towers,
    labels,
    width: week,
    depth: 6 * ROW,
    footprint: { x: 0.84, z: ROW - 0.16 },
    top: 12,
    from: [-0.45, 0.6, 1],
  };
}

/** Leaves out the weeks before the first usage, but shows at least half a year. */
export function firstWeek({ start, end, days }: Calendar): Date {
  const day = parseDay(start);
  const first = Object.keys(days).toSorted()[0] ?? end;
  const unused = (parseDay(first).getTime() - day.getTime()) / DAY;
  const spare = (parseDay(end).getTime() - day.getTime()) / DAY - LEAST_WEEKS * 7;
  const weeks = Math.max(0, Math.floor(Math.min(unused, spare) / 7));
  day.setDate(day.getDate() + weeks * 7);
  return day;
}
