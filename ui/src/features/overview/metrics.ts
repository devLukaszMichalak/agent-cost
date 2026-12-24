// What the chart can measure.

import { count, tokens, usd, usdShort } from "../../lib/format.ts";

export type Metric = "cost" | "tokens" | "calls";

export const METRICS: readonly { id: Metric; label: string }[] = [
  { id: "cost", label: "Cost" },
  { id: "tokens", label: "Tokens" },
  { id: "calls", label: "Calls" },
];

/** An amount as text, such as $12.50, 3.2M or 1,234. */
export function formatAmount(value: number, metric: Metric): string {
  if (metric === "cost") return usd(value);
  return metric === "tokens" ? tokens(value) : count(value);
}

/** A shorter text for the chart's axis. */
export function formatAxis(value: number, metric: Metric): string {
  return metric === "cost" ? usdShort(value) : tokens(value).replace(/\.0+(?=\D|$)/, "");
}

/** First digits of the axis' end. The axis is halved, and half a call would make no sense. */
export function axisSteps(metric: Metric): readonly number[] {
  return metric === "cost" ? [1, 2, 2.5, 5, 10] : [2, 4, 6, 10];
}
