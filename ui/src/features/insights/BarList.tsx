import { For } from "solid-js";

import { hoverProps } from "../../components/HoverBox.tsx";
import type { Hover } from "../../components/HoverBox.tsx";

export interface BarPart {
  value: number;
  color: string;
  /** Drawn paler, for an estimate. */
  faded?: boolean;
}

export interface BarRow {
  label: string;
  /** Text at the end of the row. */
  value: string;
  parts: readonly BarPart[];
  hover: Hover;
}

/** Named rows with horizontal bars. The longest bar fills the width. */
export function BarList(props: { rows: readonly BarRow[]; max: number }) {
  return (
    <For each={props.rows}>
      {(row) => (
        <div
          class="hover:bg-surface -mx-2 grid grid-cols-[200px_1fr_84px] items-center gap-3.5 rounded-md px-2 py-1.5"
          {...hoverProps(() => row.hover)}
        >
          <span class="truncate">{row.label}</span>
          <span class="flex h-3.5 gap-0.5">
            <For each={row.parts.filter((part) => part.value > 0)}>
              {(part) => (
                <i
                  class={["h-full min-w-px last:rounded-r", { "opacity-40": part.faded === true }]}
                  style={{
                    width: `${(part.value / props.max) * 100}%`,
                    "background-color": part.color,
                  }}
                />
              )}
            </For>
          </span>
          <span class="text-right font-semibold tabular-nums">{row.value}</span>
        </div>
      )}
    </For>
  );
}
