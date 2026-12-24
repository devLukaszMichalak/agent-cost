import { hourName, percent, usd, WEEKDAYS } from "../../lib/format.ts";
import { heatColor, heatLevel } from "../../lib/heat.ts";
import type { Limits } from "../../lib/heat.ts";
import type { AxisLabel, HeatCell } from "./HeatMap.tsx";

export const HOURS = 24;

export const HOUR_COLUMNS: readonly AxisLabel[] = [0, 3, 6, 9, 12, 15, 18, 21].map((at) => ({
  at,
  text: hourName(at),
}));

export const HOUR_ROWS: readonly AxisLabel[] = WEEKDAYS.map((name, at) => ({
  at,
  text: name.slice(0, 3),
}));

type Hours = readonly (readonly number[])[];

/** A cell per weekday and hour. */
export function hourCells(hours: Hours, total: number, limits: Limits): HeatCell[] {
  return hours.flatMap((row, weekday) =>
    row.map((cost, hour) => ({
      column: hour,
      row: weekday,
      color: heatColor(heatLevel(cost, limits)),
      hover: {
        title: `${WEEKDAYS[weekday]} · ${hourRange(hour)}`,
        rows: [
          { label: "Cost", value: usd(cost) },
          { label: "Share of cost", value: percent(total > 0 ? cost / total : 0) },
        ],
      },
    })),
  );
}

export function hoursNote(hours: Hours): string {
  const costs = hours.flat();
  const highest = Math.max(0, ...costs);
  if (highest === 0) return "Cost by weekday and hour.";
  const at = costs.indexOf(highest);
  const when = `${WEEKDAYS[Math.floor(at / HOURS)]}, ${hourRange(at % HOURS)}`;
  return `Cost by weekday and hour. Most expensive: ${when}.`;
}

function hourRange(hour: number): string {
  return `${hourName(hour)}–${hourName(hour + 1)}`;
}
