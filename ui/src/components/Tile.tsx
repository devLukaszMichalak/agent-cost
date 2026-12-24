import { Show } from "solid-js";

/** A labelled number. */
export function Tile(props: { label: string; value: string; detail?: string }) {
  return (
    <div class="min-w-0">
      <div class="text-muted text-[12.5px]">{props.label}</div>
      <div class="mt-0.5 text-lg/[1.45] font-semibold tabular-nums">{props.value}</div>
      <Show when={props.detail}>
        {(detail) => (
          <div class="text-muted truncate text-[12.5px]" title={detail()}>
            {detail()}
          </div>
        )}
      </Show>
    </div>
  );
}
