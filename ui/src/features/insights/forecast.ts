import type { Forecast } from "../../api/types.ts";
import { formatDay, formatMonth, usd } from "../../lib/format.ts";
import { heatColor } from "../../lib/heat.ts";
import type { BarRow } from "./BarList.tsx";

const COLOR = heatColor(3);

export interface ForecastView {
  title: string;
  note: string;
  rows: BarRow[];
  max: number;
}

/** The last months, with the current one extended by what is still expected. */
export function forecastView({ months, rest }: Forecast, today: string): ForecastView {
  const month = today.slice(0, 7);
  const soFar = months.find((m) => m.month === month)?.cost ?? 0;
  const total = soFar + rest;
  const rows = months.map((m): BarRow => {
    const label = formatMonth(m.month, { month: "long", year: "numeric" });
    if (m.month !== month) {
      return {
        label,
        value: usd(m.cost),
        parts: [{ value: m.cost, color: COLOR }],
        hover: { title: label, rows: [{ label: "Cost", value: usd(m.cost) }] },
      };
    }
    return {
      label,
      value: usd(total),
      parts: [
        { value: m.cost, color: COLOR },
        { value: rest, color: COLOR, faded: true },
      ],
      hover: {
        title: label,
        rows: [
          { label: `Until ${formatDay(today)}`, value: usd(m.cost) },
          { label: "Expected after that", value: usd(rest) },
          { label: "Forecast", value: usd(total) },
        ],
      },
    };
  });
  return {
    title: `${formatMonth(month, { month: "long" })} forecast: ${usd(total)}`,
    note: `${usd(soFar)} so far. Assumes the remaining days cost the same as those weekdays did over the past four weeks.`,
    rows,
    max: Math.max(total, ...months.map((m) => m.cost)) || 1,
  };
}
