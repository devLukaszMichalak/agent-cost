import { Show } from "solid-js";

import type { Summary } from "../../api/types.ts";
import { count, formatDay, tokens } from "../../lib/format.ts";

/** What is stored where, and which models are missing from the total. */
export function StoreFooter(props: { store: Summary["store"]; unpriced: Summary["unpriced"] }) {
  const since = () => {
    const first = props.store.firstDay;
    return first === null
      ? "—"
      : formatDay(first, { year: "numeric", month: "short", day: "numeric" });
  };
  const unpriced = () =>
    Object.entries(props.unpriced)
      .map(([model, used]) => `${model} (${tokens(used)} tokens)`)
      .join(", ");
  return (
    <footer class="text-faint mt-7 text-xs">
      {count(props.store.records)} stored model calls since {since()} · data kept in{" "}
      <code class="text-muted">{props.store.dataDir}</code>
      <Show when={unpriced()}>
        {(models) => <div>Not priced (no rate in the price table): {models()}</div>}
      </Show>
    </footer>
  );
}
