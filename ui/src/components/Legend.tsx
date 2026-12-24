import { For, Show } from "solid-js";

export interface LegendEntry {
  label: string;
  color: string;
  /** Shown after the label. */
  value?: string;
}

/** Colored squares with their meaning. */
export function Legend(props: { entries: readonly LegendEntry[]; class?: string }) {
  return (
    <div
      class={["text-muted flex flex-wrap gap-x-4.5 gap-y-1 text-[12.5px]", props.class ?? "mt-2.5"]}
    >
      <For each={props.entries}>
        {(entry) => (
          <span class="whitespace-nowrap">
            <Swatch color={entry.color} />
            {entry.label}
            <Show when={entry.value}>
              {(value) => <b class="text-text ml-1 font-semibold tabular-nums">{value()}</b>}
            </Show>
          </span>
        )}
      </For>
    </div>
  );
}

export function Swatch(props: { color: string }) {
  return (
    <i class="mr-1.5 inline-block size-2 rounded-xs" style={{ "background-color": props.color }} />
  );
}
