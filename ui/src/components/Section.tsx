import { Show } from "solid-js";
import type { ParentProps } from "solid-js";

/** A titled part of a tab, with an optional explanation. */
export function Section(props: ParentProps<{ title: string; note?: string }>) {
  return (
    <section class="mt-8">
      <h2 class="mb-2.5 text-sm font-semibold">{props.title}</h2>
      <Show when={props.note}>
        {(note) => <p class="text-muted -mt-1.5 mb-3 text-[12.5px]">{note()}</p>}
      </Show>
      {props.children}
    </section>
  );
}
