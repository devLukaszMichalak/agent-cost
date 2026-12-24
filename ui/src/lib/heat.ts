// Splits costs into the five colors of the calendar, the hours and the 3D towers.

import { usdShort } from "./format.ts";

/** Three costs that separate the four levels above zero. */
export type Limits = readonly [number, number, number];

export const HEAT_LEVELS = [0, 1, 2, 3, 4] as const;
const DEFAULT_LIMITS: Limits = [1, 2, 5];
const QUANTILES = [0.35, 0.7, 0.92] as const;
const STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10] as const;

/**
 * Round limits that follow how the values are spread, so one huge day does not turn every other
 * day dark.
 */
export function heatLimits(values: readonly number[]): Limits {
  const sorted = values.filter((v) => v > 0).toSorted((a, b) => a - b);
  if (sorted.length === 0) return DEFAULT_LIMITS;
  const at = (quantile: number): number =>
    nearestStep(sorted[Math.floor(quantile * (sorted.length - 1))] ?? 1);
  const low = at(QUANTILES[0]);
  const middle = above(low, at(QUANTILES[1]));
  return [low, middle, above(middle, at(QUANTILES[2]))];
}

/** 0 for nothing, then 1 to 4. */
export function heatLevel(value: number, limits: Limits): number {
  return value > 0 ? 1 + limits.filter((limit) => value >= limit).length : 0;
}

/** Defined in styles.css. */
export function heatColor(level: number): string {
  return `var(--color-heat-${level})`;
}

/** A legend entry per level. */
export function heatLegend(
  [low, middle, high]: Limits,
  format = usdShort,
): { label: string; color: string }[] {
  const labels = [
    "None",
    `Under ${format(low)}`,
    `${format(low)} to ${format(middle)}`,
    `${format(middle)} to ${format(high)}`,
    `${format(high)} and up`,
  ];
  return labels.map((label, level) => ({ label, color: heatColor(level) }));
}

/** The candidate, or the next round number if it does not lie above the previous limit. */
function above(previous: number, candidate: number): number {
  return candidate > previous * 1.01 ? candidate : nextStep(previous);
}

function nearestStep(value: number): number {
  const power = powerOfTen(value);
  const digits = value / power;
  let best: number = STEPS[0];
  for (const step of STEPS) if (Math.abs(step - digits) < Math.abs(best - digits)) best = step;
  return best * power;
}

function nextStep(value: number): number {
  const power = powerOfTen(value);
  return (STEPS.find((step) => step > (value / power) * 1.01) ?? 10) * power;
}

function powerOfTen(value: number): number {
  return 10 ** Math.floor(Math.log10(value) + 1e-9);
}
