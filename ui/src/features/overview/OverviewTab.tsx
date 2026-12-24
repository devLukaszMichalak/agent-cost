import { createMemo, latest, onSettled } from "solid-js";

import { getSummary } from "../../api/client.ts";
import type { Summary } from "../../api/types.ts";
import { plural, usd } from "../../lib/format.ts";
import type { Period } from "../../lib/periods.ts";
import { Breakdown } from "./Breakdown.tsx";
import { ChartPanel } from "./ChartPanel.tsx";
import { CostSplits } from "./CostSplits.tsx";
import { ProviderList } from "./ProviderList.tsx";
import type { Selection } from "./selection.ts";
import { StoreFooter } from "./StoreFooter.tsx";
import { Totals } from "./Totals.tsx";

interface Props {
  period: Period;
  /** Counts finished scans. The data is read again when it changes. */
  scans: number;
  selection: Selection;
}

/** Total cost, a chart over time, and breakdowns by provider, model, month and session. */
export function OverviewTab(props: Props) {
  const data = createMemo(() => load(props.period, props.selection.provider(), props.scans));
  // The chosen model may have no usage in this period.
  const model = () =>
    data().models.find((entry) => entry.model === props.selection.model()) ?? null;

  onSettled(() => {
    const clearModel = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.selection.setModel(null);
    };
    document.addEventListener("keydown", clearModel);
    return () => document.removeEventListener("keydown", clearModel);
  });

  return (
    <main class="mx-auto max-w-[1120px] px-7 pt-6 pb-10">
      <div class="grid grid-cols-[300px_minmax(0,1fr)] gap-9">
        <div>
          <div class="text-[40px]/[1.1] font-bold tracking-[-0.5px] tabular-nums">
            {usd(data().total)}
          </div>
          <div class="text-muted mt-1 text-[12.5px]">
            {plural(data().sessions, "session")} · API-equivalent estimate
          </div>
          <ProviderList
            providers={data().providers}
            selected={latest(props.selection.provider)}
            onSelect={props.selection.setProvider}
          />
        </div>
        <ChartPanel
          data={data()}
          provider={props.selection.provider()}
          model={model()}
          onClearModel={() => props.selection.setModel(null)}
        />
      </div>
      <Totals totals={data().totals} />
      <CostSplits data={data()} />
      <Breakdown
        data={data()}
        selection={props.selection}
        period={props.period}
        scans={props.scans}
      />
      <StoreFooter store={data().store} unpriced={data().unpriced} />
    </main>
  );
}

/** `scans` is only here so that the memo above depends on it. */
function load(
  period: Period,
  provider: ReturnType<Selection["provider"]>,
  _scans: number,
): Promise<Summary> {
  return getSummary(period, provider);
}
