import { Show, createMemo } from "solid-js";

import type { ModelShare, ProviderId, Summary } from "../../api/types.ts";
import { Legend } from "../../components/Legend.tsx";
import { Segmented } from "../../components/Segmented.tsx";
import { createSetting } from "../../lib/settings.ts";
import { buildChart, hasUsage } from "./chartData.ts";
import type { ChartType, Unit } from "./chartData.ts";
import { CostPlot } from "./CostPlot.tsx";
import { ModelChip } from "./ModelChip.tsx";

const TYPES: readonly { id: ChartType; label: string }[] = [
  { id: "bar", label: "Bars" },
  { id: "line", label: "Lines" },
];
const TITLES: Record<Unit, string> = {
  hour: "Hourly cost",
  day: "Daily cost",
  week: "Weekly cost",
};

interface Props {
  data: Summary;
  provider: ProviderId | null;
  model: ModelShare | null;
  onClearModel: () => void;
}

/** The cost chart with its title, legend and the choice between bars and lines. */
export function ChartPanel(props: Props) {
  const [type, setType] = createSetting("chartType", ["bar", "line"], "bar");
  const chart = createMemo(() => buildChart(props.data, props.provider, props.model, new Date()));
  const legend = () =>
    chart().series.length > 1
      ? chart().series.map(({ name, color }) => ({ label: name, color }))
      : [];
  return (
    <div>
      <div class="mb-1.5 flex items-start justify-between gap-6">
        <h2 class="flex-none text-sm font-semibold">
          {TITLES[chart().unit]}
          <Show when={props.model}>
            {(model) => (
              <ModelChip model={model()} ranks={props.data.ranks} onClear={props.onClearModel} />
            )}
          </Show>
        </h2>
        <Legend entries={legend()} class="flex-1 justify-end" />
        <Segmented small label="Chart type" options={TYPES} value={type()} onChange={setType} />
      </div>
      <div class="relative h-[250px]">
        <Show
          when={hasUsage(chart())}
          fallback={
            <p class="text-muted absolute inset-0 grid place-items-center">
              No usage in this period
            </p>
          }
        >
          <CostPlot chart={chart()} type={type()} />
        </Show>
      </div>
    </div>
  );
}
