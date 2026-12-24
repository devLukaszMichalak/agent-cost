// The box ECharts shows next to the mouse. ECharts takes it as HTML text.

import { usd } from "../../lib/format.ts";
import { pointTitle, pointTotal } from "./chartData.ts";
import type { CostChart, Point } from "./chartData.ts";

/** With more series than this, those without a cost are left out. */
const ALWAYS_SHOWN = 4;

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export function tooltipHtml({ series, unit }: CostChart, point: Point): string {
  const title = `<div class="mb-1 font-semibold">${pointTitle(point, unit)}</div>`;
  if (point.future) return `${title}<div class="text-muted">Not yet</div>`;
  const rows = series
    .map(({ name, color }, index) => ({ name, color, cost: point.values[index] ?? 0 }))
    .filter(({ cost }) => series.length <= ALWAYS_SHOWN || cost > 0)
    .map(({ name, color, cost }) => {
      const swatch = `<i class="mr-1.5 inline-block size-[7px] rounded-xs" style="background:${color}"></i>`;
      return row(`${swatch}${escapeHtml(name)}`, usd(cost));
    });
  const total =
    series.length > 1
      ? row("Total", usd(pointTotal(point)), "mt-1 border-t border-raised-line pt-1")
      : "";
  return title + rows.join("") + total;
}

function row(label: string, value: string, extra = ""): string {
  return (
    `<div class="flex justify-between gap-3.5 ${extra}"><span class="text-muted">${label}</span>` +
    `<span class="tabular-nums">${value}</span></div>`
  );
}

function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"]/g, (character) => ENTITIES[character] ?? character);
}
