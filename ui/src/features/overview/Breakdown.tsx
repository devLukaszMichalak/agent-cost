import { Show } from "solid-js";

import type { Summary } from "../../api/types.ts";
import { Segmented } from "../../components/Segmented.tsx";
import { ModelTable } from "./ModelTable.tsx";
import { MonthTable } from "./MonthTable.tsx";
import type { Selection } from "./selection.ts";

const MODES = [
  { id: "model", label: "Model" },
  { id: "month", label: "Month" },
] as const;

/** The table at the bottom, by model or by month. */
export function Breakdown(props: { data: Summary; selection: Selection }) {
  return (
    <section class="mt-8">
      <div class="mb-1.5 flex items-start justify-between gap-6">
        <h2 class="text-sm font-semibold">Breakdown</h2>
        <Segmented
          label="Breakdown"
          options={MODES}
          value={props.selection.breakdown()}
          onChange={props.selection.setBreakdown}
        />
      </div>
      <Show
        when={props.selection.breakdown() === "model"}
        fallback={<MonthTable data={props.data} />}
      >
        <ModelTable
          data={props.data}
          selected={props.selection.model()}
          onSelect={props.selection.setModel}
        />
      </Show>
    </section>
  );
}
