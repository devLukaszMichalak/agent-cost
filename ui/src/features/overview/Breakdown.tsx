import { Match, Switch, latest } from "solid-js";

import type { Summary } from "../../api/types.ts";
import { Segmented } from "../../components/Segmented.tsx";
import type { Period } from "../../lib/periods.ts";
import { ModelTable } from "./ModelTable.tsx";
import { MonthTable } from "./MonthTable.tsx";
import type { Selection } from "./selection.ts";
import { SessionTable } from "./SessionTable.tsx";

const MODES = [
  { id: "model", label: "Model" },
  { id: "month", label: "Month" },
  { id: "session", label: "Session" },
] as const;

interface Props {
  data: Summary;
  selection: Selection;
  period: Period;
  scans: number;
}

/** The table at the bottom, by model, month or session. */
export function Breakdown(props: Props) {
  return (
    <section class="mt-8">
      <div class="mb-1.5 flex items-start justify-between gap-6">
        <h2 class="text-sm font-semibold">Breakdown</h2>
        <Segmented
          label="Breakdown"
          options={MODES}
          value={latest(props.selection.breakdown)}
          onChange={props.selection.setBreakdown}
        />
      </div>
      <Switch>
        <Match when={props.selection.breakdown() === "model"}>
          <ModelTable
            data={props.data}
            selected={props.selection.model()}
            onSelect={props.selection.setModel}
          />
        </Match>
        <Match when={props.selection.breakdown() === "month"}>
          <MonthTable data={props.data} />
        </Match>
        <Match when={props.selection.breakdown() === "session"}>
          <SessionTable
            period={props.period}
            provider={props.selection.provider()}
            scans={props.scans}
            ranks={props.data.ranks}
          />
        </Match>
      </Switch>
    </section>
  );
}
