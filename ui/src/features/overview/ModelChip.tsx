import type { ModelShare, Ranks } from "../../api/types.ts";
import { modelColor } from "../../lib/providers.ts";
import { formatAmount } from "./metrics.ts";
import type { Metric } from "./metrics.ts";

interface Props {
  model: ModelShare;
  metric: Metric;
  ranks: Ranks;
  onClear: () => void;
}

/** Names the model the chart is narrowed down to. */
export function ModelChip(props: Props) {
  const color = () => modelColor(props.ranks, props.model.model, props.model.provider);
  return (
    <span class="border-line bg-surface ml-2.5 inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-1 pl-2.5 align-[1px] text-[12.5px] font-normal">
      <span class="size-2 rounded-full" style={{ "background-color": color() }} />
      {props.model.model} · {formatAmount(props.model[props.metric], props.metric)}
      <button
        type="button"
        class="text-muted hover:text-text cursor-pointer px-1.5 text-sm leading-none"
        title="Show all models (Esc)"
        aria-label="Show all models"
        onClick={() => props.onClear()}
      >
        ×
      </button>
    </span>
  );
}
