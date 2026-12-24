import type { ModelUse } from "../../api/types.ts";
import { count, tokens, usd } from "../../lib/format.ts";
import { PROVIDER_COLORS } from "../../lib/providers.ts";
import type { BarRow } from "./BarList.tsx";

const TOP_MODELS = 10;
const MIN_CALLS = 20; // a handful of calls says little about a model

/** Cost per 100 calls. */
export function modelRate(model: ModelUse): number {
  return (model.cost / model.calls) * 100;
}

/** The models with the highest total cost, ordered by their cost per 100 calls. */
export function topModels(models: readonly ModelUse[]): ModelUse[] {
  return models
    .filter((m) => m.calls >= MIN_CALLS)
    .toSorted((a, b) => b.cost - a.cost)
    .slice(0, TOP_MODELS)
    .toSorted((a, b) => modelRate(b) - modelRate(a));
}

export function modelRow(model: ModelUse): BarRow {
  const rate = modelRate(model);
  const color = PROVIDER_COLORS[model.provider];
  return {
    label: model.model,
    value: usd(rate),
    parts: [{ value: rate, color }],
    hover: {
      title: model.model,
      rows: [
        { label: "Cost per 100 calls", value: usd(rate), color },
        { label: "Calls", value: count(model.calls) },
        { label: "Average context", value: `${tokens(Math.round(model.context))} tokens` },
        { label: "Total cost", value: usd(model.cost) },
      ],
    },
  };
}
