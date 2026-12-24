import type { Calendar } from "../../api/types.ts";
import { dayKey, formatDay, formatFullDay, parseDay, usd, WEEKDAYS } from "../../lib/format.ts";
import { heatColor, heatLevel } from "../../lib/heat.ts";
import type { Limits } from "../../lib/heat.ts";
import type { AxisLabel, HeatCell } from "./HeatMap.tsx";

export const WEEKS = 53;
const MIN_LABEL_DISTANCE = 3; // weeks a month's name needs

export const CALENDAR_ROWS: readonly AxisLabel[] = [0, 2, 4].map((at) => ({
  at,
  text: WEEKDAYS[at]?.slice(0, 3) ?? "",
}));

/** A cell per day: a column per week, Monday at the top. */
export function calendarCells({ start, end, days }: Calendar, limits: Limits): HeatCell[] {
  return daysBetween(start, end).map((day, index) => {
    const cost = days[day] ?? 0;
    return {
      column: Math.floor(index / 7),
      row: index % 7,
      color: heatColor(heatLevel(cost, limits)),
      hover: { title: formatFullDay(day), rows: [{ label: "Cost", value: usd(cost) }] },
    };
  });
}

/** Month names above the first full week of each month. */
export function monthLabels({ start, end }: Calendar): AxisLabel[] {
  const mondays = daysBetween(start, end).filter((_, index) => index % 7 === 0);
  const labels: AxisLabel[] = [];
  for (const [week, monday] of mondays.entries()) {
    const previous = mondays[week - 1];
    const isNewMonth = previous !== undefined && previous.slice(0, 7) !== monday.slice(0, 7);
    const last = labels.at(-1);
    if (isNewMonth && (!last || week - last.at >= MIN_LABEL_DISTANCE)) {
      labels.push({ at: week, text: formatDay(monday, { month: "short" }) });
    }
  }
  return labels;
}

function daysBetween(start: string, end: string): string[] {
  const days: string[] = [];
  const at = parseDay(start);
  for (let day = start; day <= end; day = dayKey(at)) {
    days.push(day);
    at.setDate(at.getDate() + 1);
  }
  return days;
}
