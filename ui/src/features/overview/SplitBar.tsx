import { For } from "solid-js";

import { Legend } from "../../components/Legend.tsx";
import { usd } from "../../lib/format.ts";

export interface Part {
  label: string;
  cost: number;
  color: string;
}

/** A thin bar divided by cost, with a legend that names the amounts. */
export function SplitBar(props: { title: string; parts: readonly Part[] }) {
  return (
    <div>
      <h2 class="mb-2.5 text-sm font-semibold">{props.title}</h2>
      <div class="bg-surface flex h-2 gap-0.5 overflow-hidden rounded-sm">
        <For each={props.parts.filter((part) => part.cost > 0)}>
          {(part) => (
            <div
              title={`${part.label}: ${usd(part.cost)}`}
              style={{ flex: `${part.cost} 0 0`, "background-color": part.color }}
            />
          )}
        </For>
      </div>
      <Legend
        entries={props.parts.map(({ label, cost, color }) => ({ label, color, value: usd(cost) }))}
      />
    </div>
  );
}
